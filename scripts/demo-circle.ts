// Demo circles for judges (devnet).
//
//   npm run demo            → creates DEMO_COUNT circles (default 2): 4 seats, 2-minute rounds, 3 funded bots,
//                             one seat left for you. Bots pay by SPL auto-pay allowance to the circle PDA;
//                             bot #1 approves only ONE round, so it receives round 1 and then walks away.
//   npm run keeper          → loops forever: pulls bot auto-payments, covers/slashes, pays out, closes, settles.
//                             (Optional: the app's "Run the circle" button does the same steps.)
//   npm run init-faucet     → one-time: creates the test USDC mint + faucet.
//
// Funder/admin keypair: ~/.config/solana/id.json (override with FUNDER_KEYPAIR). Bots are throwaway keys; they pay only\n// through their on-chain allowances, so nothing secret is stored. scripts/.bots/ lists demo circles for the keeper.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  type Address,
  type Instruction,
  type KeyPairSigner,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase58Decoder,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  getU64Encoder,
  lamports,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import { TOKEN_PROGRAM_ADDRESS, fetchMaybeToken, findAssociatedTokenPda, getApproveInstruction } from '@solana-program/token'
import {
  TURN_PROGRAM_ADDRESS,
  CircleStatus,
  PayoutMode,
  fetchMaybeCircle,
  fetchMaybeFaucetState,
  fetchAllMaybeMember,
  getInitFaucetInstructionAsync,
  getFaucetMintInstructionAsync,
  getCreateCircleInstructionAsync,
  getJoinInstructionAsync,
  getCollectInstructionAsync,
  getCoverShortfallInstructionAsync,
  getSlashInstructionAsync,
  getPayoutInstructionAsync,
  getCloseCircleInstructionAsync,
  getSettleMemberInstructionAsync,
} from '../program/clients/generated/index.ts'

const RPC = process.env.RPC_URL ?? 'https://api.devnet.solana.com'
const WS = RPC.replace('https://', 'wss://').replace('http://', 'ws://')
const rpc = createSolanaRpc(RPC)
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions: createSolanaRpcSubscriptions(WS) })
const BOTS_DIR = join(import.meta.dirname, '.bots')
const U = 1_000_000n
const CONTRIBUTION = 10n * U
const SEATS = 4
const ROUND_SECS = 120n
const GRACE_SECS = 30n
const enc = getAddressEncoder()

const pda = async (seeds: (string | Uint8Array)[]) => (await getProgramDerivedAddress({ programAddress: TURN_PROGRAM_ADDRESS, seeds: seeds as any }))[0]
const mintPda = () => pda(['usdc'])
const memberPda = (c: Address, w: Address) => pda(['member', enc.encode(c) as Uint8Array, enc.encode(w) as Uint8Array])
const repPda = (w: Address) => pda(['rep', enc.encode(w) as Uint8Array])
const ata = async (owner: Address) => (await findAssociatedTokenPda({ owner, mint: await mintPda(), tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]

async function loadKeypair(path: string) {
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, 'utf8'))))
}

async function send(payer: KeyPairSigner, ixs: Instruction[], label: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      const msg = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(payer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
        (m) => appendTransactionMessageInstructions(ixs, m),
      )
      const tx = await signTransactionMessageWithSigners(msg)
      await sendAndConfirm(tx as any, { commitment: 'confirmed' })
      const sig = getSignatureFromTransaction(tx)
      console.log(`  ✓ ${label}  ${sig}`)
      return sig
    } catch (e) {
      if (attempt >= 4) throw e
      console.log(`  … retry ${label}: ${(e as Error).message.slice(0, 120)}`)
      await new Promise((r) => setTimeout(r, 2000 * attempt))
    }
  }
}

async function ensureFaucet(admin: KeyPairSigner) {
  const [faucet] = await getProgramDerivedAddress({ programAddress: TURN_PROGRAM_ADDRESS, seeds: ['faucet'] })
  const f = await fetchMaybeFaucetState(rpc, faucet)
  if (f.exists) {
    console.log(`faucet ok · test USDC mint ${f.data.mint}`)
    return f.data.mint
  }
  await send(admin, [await getInitFaucetInstructionAsync({ admin, dailyCap: 10_000n * U })], 'init_faucet')
  const mint = await mintPda()
  console.log(`faucet created · test USDC mint ${mint}`)
  return mint
}

async function createDemo(funder: KeyPairSigner) {
  const bots = [await generateKeyPairSigner(), await generateKeyPairSigner(), await generateKeyPairSigner()]
  await send(funder, bots.map((b) => getTransferSolInstruction({ source: funder, destination: b.address, amount: lamports(40_000_000n) })), 'fund bots with SOL')
  const day = BigInt(Math.floor(Date.now() / 1000)) / 86_400n
  for (const b of bots) await send(b, [await getFaucetMintInstructionAsync({ user: b, mint: await mintPda(), day, amount: 100n * U })], `faucet → ${b.address.slice(0, 4)}`)

  const circleId = BigInt(Date.now())
  const circle = await pda(['circle', enc.encode(bots[0].address) as Uint8Array, getU64Encoder().encode(circleId) as Uint8Array])
  await send(
    bots[0],
    [
      await getCreateCircleInstructionAsync({
        creator: bots[0],
        circle,
        mint: await mintPda(),
        creatorToken: await ata(bots[0].address),
        circleId,
        contribution: CONTRIBUTION,
        maxMembers: SEATS,
        roundSecs: ROUND_SECS,
        payoutMode: PayoutMode.Fixed,
        holdbackBps: 3000,
        reserveBps: 2000,
        lateFeeBps: 500,
        graceSecs: GRACE_SECS,
        localName: process.argv.includes('--agents') ? 'Agents demo circle' : 'Demo family chama',
        verifiedSeeker: false,
      }),
    ],
    'create circle',
  )
  for (const b of bots.slice(1)) {
    await send(b, [await getJoinInstructionAsync({ joiner: b, circle, member: await memberPda(circle, b.address), rep: await repPda(b.address), joinerToken: await ata(b.address), verifiedSeeker: false })], `join ${b.address.slice(0, 4)}`)
  }
  // Auto-pay allowances. Default demo: bot #1 (first in payout order) approves only one round, so it walks away after
  // receiving and the default protection kicks in. --agents: every bot approves all rounds plus late fees, so the
  // circle runs a clean full cycle (everyone pays, everyone receives the pot once).
  const agents = process.argv.includes('--agents')
  for (const [i, b] of bots.entries()) {
    const rounds = agents ? BigInt(SEATS) : i === 0 ? 1n : BigInt(SEATS)
    const allowance = agents ? (CONTRIBUTION * rounds * 125n) / 100n : CONTRIBUTION * rounds
    await send(b, [getApproveInstruction({ source: await ata(b.address), delegate: circle, owner: b, amount: allowance })], `approve ${rounds} round(s) for ${b.address.slice(0, 4)}`)
  }
  mkdirSync(BOTS_DIR, { recursive: true })
  writeFileSync(join(BOTS_DIR, `${circle}.json`), JSON.stringify({ circle, createdAt: Date.now(), bots: bots.map((b) => b.address), walkAway: bots[0].address }, null, 1))
  console.log(`\nDemo circle ready: ${circle}\n  Join link: turn://join?circle=${circle}\n  Explorer: https://explorer.solana.com/address/${circle}?cluster=devnet\n`)
  return circle
}

async function crankOnce(caller: KeyPairSigner, circle: Address) {
  const c = await fetchMaybeCircle(rpc, circle)
  if (!c.exists) return
  const d = c.data
  const now = BigInt(Math.floor(Date.now() / 1000))
  const ixs: Instruction[] = []
  const labels: string[] = []
  const wallets = d.roster.map((r) => r.wallet)
  const members = await fetchAllMaybeMember(rpc, await Promise.all(wallets.map((w) => memberPda(circle, w))))
  if (d.status === CircleStatus.Active) {
    const deadline = d.roundStart + d.roundSecs
    let satisfied = d.paidCount
    for (const [i, m] of members.entries()) {
      if (!m.exists) continue
      if (((m.data.paidRounds >> BigInt(d.currentRound)) & 1n) === 1n) continue
      const tok = await fetchMaybeToken(rpc, await ata(wallets[i]))
      // Same rule as the app's planCrank: the allowance (and balance) must cover what is owed *now*, late fee
      // included; otherwise collect only pays part, the round stays unpaid and the payout fails (RoundUnpaid).
      const late = now > d.roundStart + d.roundSecs + d.graceSecs
      const owed = d.contribution + (late ? (d.contribution * BigInt(d.lateFeeBps)) / 10_000n : 0n) - (m.data.partialRound === d.currentRound ? m.data.partialPaid : 0n)
      const delegated = tok.exists && tok.data.delegate.__option === 'Some' && tok.data.delegate.value === circle && tok.data.delegatedAmount >= owed && tok.data.amount >= owed
      if (delegated) {
        ixs.push(await getCollectInstructionAsync({ caller, circle, member: m.address, memberToken: await ata(wallets[i]) }))
        labels.push(`collect ${wallets[i].slice(0, 4)}`)
        satisfied++
      } else if (now >= deadline && !m.data.received) {
        ixs.push(await getCoverShortfallInstructionAsync({ caller, circle, member: m.address }))
        labels.push(`cover ${wallets[i].slice(0, 4)}`)
        satisfied++
      } else if (now > deadline + d.graceSecs && m.data.received) {
        ixs.push(await getSlashInstructionAsync({ caller, circle, member: m.address, rep: await repPda(wallets[i]) }))
        labels.push(`slash ${wallets[i].slice(0, 4)}`)
        satisfied++
      }
    }
    if (now >= deadline && satisfied >= d.memberCount) {
      const w = wallets[d.currentRound]
      ixs.push(await getPayoutInstructionAsync({ caller, circle, winnerMember: await memberPda(circle, w), winnerToken: await ata(w) }))
      labels.push(`payout round ${d.currentRound + 1} → ${w.slice(0, 4)}`)
    }
  } else if (d.status === CircleStatus.Completed) {
    ixs.push(await getCloseCircleInstructionAsync({ caller, circle }))
    labels.push('close')
  } else if (d.status === CircleStatus.Closed) {
    for (const [i, m] of members.entries()) {
      if (!m.exists || m.data.settled) continue
      ixs.push(await getSettleMemberInstructionAsync({ caller, circle, member: m.address, rep: await repPda(wallets[i]), memberToken: await ata(wallets[i]) }))
      labels.push(`settle ${wallets[i].slice(0, 4)}`)
    }
  }
  if (ixs.length) await send(caller, ixs, `${circle.slice(0, 6)}: ${labels.join(', ')}`)
}

async function main() {
  const funder = await loadKeypair(process.env.FUNDER_KEYPAIR ?? join(homedir(), '.config/solana/id.json'))
  console.log(`funder ${funder.address} · ${Number((await rpc.getBalance(funder.address).send()).value) / 1e9} SOL`)
  await ensureFaucet(funder)
  if (process.argv.includes('--init-only')) return
  if (process.argv.includes('--keeper')) {
    console.log('keeper running (Ctrl+C to stop)')
    for (;;) {
      const files = existsSync(BOTS_DIR) ? readdirSync(BOTS_DIR).filter((f) => f.endsWith('.json')) : []
      for (const f of files) {
        const circle = f.replace('.json', '') as Address
        try {
          await crankOnce(funder, circle)
        } catch (e) {
          console.log(`  ! ${circle.slice(0, 6)}: ${(e as Error).message.slice(0, 160)}`)
        }
      }
      await new Promise((r) => setTimeout(r, 15_000))
    }
  }
  const count = Number(process.env.DEMO_COUNT ?? 2)
  for (let i = 0; i < count; i++) await createDemo(funder)
}

void getBase58Decoder
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
