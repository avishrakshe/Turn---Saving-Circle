// Circle reads + instruction builders for server-built transactions (Blinks, Solana Pay).
// Mirrors app/src/lib/turn.ts on top of the same Codama client, so both build identical instructions.
import { createNoopSigner, getBase58Decoder, getBase64Encoder, type Address, type Instruction } from 'npm:@solana/kit@^8.6.0'
import {
  TOKEN_PROGRAM_ADDRESS,
  fetchAllMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getTransferCheckedInstruction,
} from 'npm:@solana-program/token@^0.18.0'
import { getAddMemoInstruction } from 'npm:@solana-program/memo@^0.15.0'
import {
  CIRCLE_DISCRIMINATOR,
  TURN_PROGRAM_ADDRESS,
  CircleStatus,
  fetchAllMaybeMember,
  fetchMaybeCircle,
  findMemberPda,
  findMintPda,
  findRepPda,
  getCircleDecoder,
  getCloseCircleInstructionAsync,
  getCollectInstructionAsync,
  getContributeInstructionAsync,
  getCoverShortfallInstructionAsync,
  getFaucetMintInstructionAsync,
  getJoinInstructionAsync,
  getPayoutInstructionAsync,
  getSettleMemberInstructionAsync,
  getSlashInstructionAsync,
  type Circle,
  type Member,
} from './generated/index.ts'
import { rpc } from './turn.ts'

export { CircleStatus }
export type { Circle, Member }

export const USDC_DECIMALS = 6
export const FAUCET_AMOUNT = 500_000_000n // 500 test USDC
export const usdc = (u: bigint) => (Number(u) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const nowSecs = () => BigInt(Math.floor(Date.now() / 1000))

const signer = (a: Address) => createNoopSigner(a)
export const mint = async () => (await findMintPda())[0]
export const memberPda = async (circle: Address, wallet: Address) => (await findMemberPda({ circle, payer: wallet }))[0]
export const repPda = async (wallet: Address) => (await findRepPda({ joiner: wallet }))[0]
export async function ataOf(owner: Address) {
  const [ata] = await findAssociatedTokenPda({ owner, mint: await mint(), tokenProgram: TOKEN_PROGRAM_ADDRESS })
  return ata
}

export type TokenInfo = { exists: boolean; amount: bigint; delegate: Address | null; delegatedAmount: bigint }
export type MemberView = Member & { address: Address; wallet: Address }
export type CircleView = { address: Address; circle: Circle; members: MemberView[]; tokens: Record<string, TokenInfo> }

export async function tokenInfos(owners: Address[]): Promise<TokenInfo[]> {
  const accs = await fetchAllMaybeToken(rpc, await Promise.all(owners.map(ataOf)))
  return accs.map((a) =>
    a.exists
      ? { exists: true, amount: a.data.amount, delegate: a.data.delegate.__option === 'Some' ? a.data.delegate.value : null, delegatedAmount: a.data.delegatedAmount }
      : { exists: false, amount: 0n, delegate: null, delegatedAmount: 0n },
  )
}

export async function loadCircle(address: Address): Promise<CircleView | null> {
  const acc = await fetchMaybeCircle(rpc, address)
  if (!acc.exists) return null
  const circle = acc.data
  const wallets = circle.roster.map((r) => r.wallet)
  const [members, infos] = await Promise.all([
    fetchAllMaybeMember(rpc, await Promise.all(wallets.map((w) => memberPda(address, w)))),
    tokenInfos(wallets),
  ])
  return {
    address,
    circle,
    members: members.flatMap((m, i) => (m.exists ? [{ ...m.data, address: m.address, wallet: wallets[i] }] : [])),
    tokens: Object.fromEntries(wallets.map((w, i) => [w, infos[i]])),
  }
}

/** The circle a first-time visitor should see: newest with open seats, else the newest running one. */
export async function liveDemoCircle(): Promise<Address | null> {
  const rows = (await rpc
    .getProgramAccounts(TURN_PROGRAM_ADDRESS, {
      encoding: 'base64',
      filters: [{ memcmp: { offset: 0n, bytes: getBase58Decoder().decode(CIRCLE_DISCRIMINATOR), encoding: 'base58' } }],
    } as never)
    .send()) as unknown as { pubkey: Address; account: { data: [string, string] } }[]
  const circles = rows
    .map((r) => ({ address: r.pubkey, c: getCircleDecoder().decode(getBase64Encoder().encode(r.account.data[0])) }))
    .sort((a, b) => Number(b.c.createdAt - a.c.createdAt))
  return (
    circles.find((x) => x.c.status === CircleStatus.Forming && x.c.memberCount < x.c.maxMembers)?.address ??
    circles.find((x) => x.c.status === CircleStatus.Active)?.address ??
    null
  )
}

// ───────── derived state (same rules as the program) ─────────
export const deadlineOf = (c: Circle) => c.roundStart + c.roundSecs
export const hasPaid = (m: Member, round: number) => ((m.paidRounds >> BigInt(round)) & 1n) === 1n
export function owedNow(c: Circle, m: Member, now = nowSecs()) {
  if (c.status !== CircleStatus.Active || hasPaid(m, c.currentRound)) return 0n
  const fee = now > deadlineOf(c) + c.graceSecs ? (c.contribution * BigInt(c.lateFeeBps)) / 10_000n : 0n
  return c.contribution + fee - (m.partialRound === c.currentRound ? m.partialPaid : 0n)
}

// ───────── instruction builders ─────────
export async function faucetIx(wallet: Address, amount = FAUCET_AMOUNT) {
  return getFaucetMintInstructionAsync({ user: signer(wallet), mint: await mint(), day: nowSecs() / 86_400n, amount })
}

/** Tops the wallet up from the test-USDC faucet when it holds less than `needed` (devnet convenience). */
async function topUpIfShort(wallet: Address, needed: bigint): Promise<Instruction[]> {
  const [info] = await tokenInfos([wallet])
  return info.amount >= needed ? [] : [await faucetIx(wallet)]
}

export async function joinIxs(v: CircleView, wallet: Address): Promise<Instruction[]> {
  return [
    ...(await topUpIfShort(wallet, v.circle.contribution)),
    await getJoinInstructionAsync({
      joiner: signer(wallet),
      circle: v.address,
      member: await memberPda(v.address, wallet),
      rep: await repPda(wallet),
      joinerToken: await ataOf(wallet),
      verifiedSeeker: false,
    }),
  ]
}

export async function payIxs(v: CircleView, m: MemberView, amount: bigint): Promise<Instruction[]> {
  return [
    ...(await topUpIfShort(m.wallet, amount)),
    await getContributeInstructionAsync({ payer: signer(m.wallet), circle: v.address, member: m.address, payerToken: await ataOf(m.wallet), amount }),
  ]
}

/**
 * Remittance into a savings circle, in one transaction a sender signs with any wallet (Solana Pay / Blink):
 * SPL transferChecked of what the member owes → the member's token account, a memo for their records, and, when the
 * member has auto-pay on (an SPL allowance to the circle PDA), the permissionless `collect` that moves it straight
 * into the circle vault. The sender never needs to be a member and the program needs no special instruction.
 */
export async function remitIxs(v: CircleView, sender: Address, m: MemberView, amount: bigint): Promise<{ ixs: Instruction[]; autoCollect: boolean }> {
  const usdcMint = await mint()
  const [from, to] = await Promise.all([ataOf(sender), ataOf(m.wallet)])
  const tok = v.tokens[m.wallet]
  const autoCollect = tok?.delegate === v.address && tok.delegatedAmount >= amount
  const ixs: Instruction[] = [
    ...(await topUpIfShort(sender, amount)),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: signer(sender), owner: m.wallet, mint: usdcMint }),
    getTransferCheckedInstruction({ source: from, mint: usdcMint, destination: to, authority: signer(sender), amount, decimals: USDC_DECIMALS }),
    getAddMemoInstruction({ memo: `Turn: round ${v.circle.currentRound + 1} of "${v.circle.localName}" paid for ${m.wallet.slice(0, 4)}…${m.wallet.slice(-4)}`, signers: [signer(sender)] }),
  ]
  if (autoCollect) {
    ixs.push(await getCollectInstructionAsync({ caller: signer(sender), circle: v.address, member: m.address, memberToken: to }))
  }
  return { ixs, autoCollect }
}

export type CrankStep = { kind: 'collect' | 'cover' | 'slash' | 'payout' | 'close' | 'settle'; ix: Instruction }

/** Every permissionless step due now, in program order (mirror of planCrank in app/src/lib/turn.ts). */
export async function planCrank(v: CircleView, caller: Address, now = nowSecs()): Promise<CrankStep[]> {
  const { circle: c, address } = v
  const steps: CrankStep[] = []
  const s = signer(caller)
  if (c.status === CircleStatus.Active) {
    const r = c.currentRound
    const deadline = deadlineOf(c)
    let satisfied = c.paidCount
    for (const m of v.members) {
      if (hasPaid(m, r)) continue
      const tok = v.tokens[m.wallet]
      const owed = owedNow(c, m, now)
      if (owed > 0n && tok?.delegate === address && tok.delegatedAmount >= owed && tok.amount >= owed) {
        steps.push({ kind: 'collect', ix: await getCollectInstructionAsync({ caller: s, circle: address, member: m.address, memberToken: await ataOf(m.wallet) }) })
        satisfied++
        continue
      }
      if (now < deadline) continue
      if (!m.received) {
        steps.push({ kind: 'cover', ix: await getCoverShortfallInstructionAsync({ caller: s, circle: address, member: m.address }) })
        satisfied++
      } else if (now > deadline + c.graceSecs) {
        steps.push({ kind: 'slash', ix: await getSlashInstructionAsync({ caller: s, circle: address, member: m.address, rep: await repPda(m.wallet) }) })
        satisfied++
      }
    }
    if (now >= deadline && satisfied >= c.memberCount) {
      const winner = c.roster[r].wallet
      steps.push({
        kind: 'payout',
        ix: await getPayoutInstructionAsync({ caller: s, circle: address, winnerMember: await memberPda(address, winner), winnerToken: await ataOf(winner) }),
      })
    }
  } else if (c.status === CircleStatus.Completed) {
    steps.push({ kind: 'close', ix: await getCloseCircleInstructionAsync({ caller: s, circle: address }) })
  } else if (c.status === CircleStatus.Closed) {
    for (const m of v.members) {
      if (m.settled) continue
      steps.push({
        kind: 'settle',
        ix: await getSettleMemberInstructionAsync({ caller: s, circle: address, member: m.address, rep: await repPda(m.wallet), memberToken: await ataOf(m.wallet) }),
      })
    }
  }
  return steps
}
