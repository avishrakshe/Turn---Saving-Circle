// End-to-end test of the Solana Actions / Solana Pay endpoint (supabase/functions/actions) on devnet, using a throwaway
// circle so the public demo circles are untouched. Usage: npm run e2e:actions  (ACTIONS_URL=http://localhost:8000 for a local run)
// Every transaction is fetched from the endpoint exactly as a blink / Solana Pay wallet would, signed locally, sent.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import {
  createKeyPairSignerFromBytes, createSolanaRpc, generateKeyPairSigner, getAddressEncoder, getBase64EncodedWireTransaction,
  getBase64Encoder, getProgramDerivedAddress, getTransactionDecoder, getU64Encoder, lamports, signTransaction,
  appendTransactionMessageInstructions, createTransactionMessage, pipe, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type KeyPairSigner, type Instruction, type Address,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import { findAssociatedTokenPda, getApproveInstruction, TOKEN_PROGRAM_ADDRESS, fetchToken } from '@solana-program/token'
import * as G from '../program/clients/generated/index.ts'

const BASE = process.env.ACTIONS_URL ?? 'https://wtffsapcahhaquhofxdo.supabase.co/functions/v1/actions'
const rpc = createSolanaRpc(readFileSync(new URL('./.env', import.meta.url), 'utf8').match(/^RPC_URL=(.+)$/m)![1].trim())
const U = 1_000_000n
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const [MINT] = await G.findMintPda()
const ata = async (o: Address) => (await findAssociatedTokenPda({ owner: o, mint: MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]

async function confirm(sig: string) {
  for (let i = 0; i < 60; i++) {
    const { value } = await rpc.getSignatureStatuses([sig as any]).send()
    if (value[0]?.err) throw new Error(`failed: ${JSON.stringify(value[0].err, (_, v) => (typeof v === 'bigint' ? String(v) : v))}`)
    if (value[0]?.confirmationStatus === 'confirmed' || value[0]?.confirmationStatus === 'finalized') return sig
    await sleep(1000)
  }
  throw new Error('not confirmed')
}
async function send(payer: KeyPairSigner, ixs: Instruction[], label: string) {
  const { value: bh } = await rpc.getLatestBlockhash().send()
  const msg = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m), (m) => appendTransactionMessageInstructions(ixs, m))
  const tx = await signTransactionMessageWithSigners(msg)
  await confirm(await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64' }).send())
  console.log(`  âœ“ ${label}`)
}
/** The wallet side of a blink: POST { account }, sign the returned transaction, send it, then POST the callback. */
async function blink(who: KeyPairSigner, qs: string, expectOk = true) {
  const r = await fetch(`${BASE}${qs}`, { method: 'POST', body: JSON.stringify({ account: who.address }) })
  const j: any = await r.json()
  if (!r.ok) {
    console.log(`  ${expectOk ? 'âœ—' : 'âœ“'} ${qs.split('&do=')[1]} by ${who.address.slice(0, 4)} â†’ ${r.status} "${j.message}"`)
    if (expectOk) throw new Error(j.message)
    return
  }
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(j.transaction))
  const sig = await rpc.sendTransaction(getBase64EncodedWireTransaction(await signTransaction([who.keyPair], tx)), { encoding: 'base64' }).send()
  await confirm(sig)
  const t: any = await rpc.getTransaction(sig, { maxSupportedTransactionVersion: 0, encoding: 'json' }).send()
  const done = await fetch(j.links.next.href.replace(/^https?:\/\/[^/]+\/functions\/v1\/actions/, BASE), { method: 'POST', body: JSON.stringify({ account: who.address, signature: sig }) })
  console.log(`  âœ“ ${qs.split('&do=')[1]} by ${who.address.slice(0, 4)}: "${j.message}" Â· ${t.meta.computeUnitsConsumed} CU Â· callback ${done.status}`)
  return sig
}

const funder = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, 'utf8'))))
console.log(`funder ${Number((await rpc.getBalance(funder.address).send()).value) / 1e9} SOL`)
const bots = await Promise.all([0, 1, 2].map(() => generateKeyPairSigner()))
await send(funder, bots.map((b) => getTransferSolInstruction({ source: funder, destination: b.address, amount: lamports(30_000_000n) })), 'fund 3 bots with 0.03 SOL')

const id = BigInt(Date.now())
const [circle] = await getProgramDerivedAddress({ programAddress: G.TURN_PROGRAM_ADDRESS, seeds: ['circle', getAddressEncoder().encode(bots[0].address), getU64Encoder().encode(id)] })
await send(bots[0], [await G.getFaucetMintInstructionAsync({ user: bots[0], mint: MINT, day: id / 1000n / 86_400n, amount: 100n * U })], 'faucet bot0')
await send(bots[0], [await G.getCreateCircleInstructionAsync({
  creator: bots[0], circle, mint: MINT, creatorToken: await ata(bots[0].address), circleId: id, contribution: 10n * U, maxMembers: 4, roundSecs: 120n,
  payoutMode: G.PayoutMode.Fixed, holdbackBps: 3000, reserveBps: 2000, lateFeeBps: 500, graceSecs: 30n, localName: 'Blink E2E test', verifiedSeeker: false,
})], `create circle ${circle}`)

const Q = `?circle=${circle}`
console.log('\nâ€” joins through the blink (bots have no test USDC: the join tops them up from the faucet in the same tx)')
await blink(bots[1], `${Q}&do=join`)
await blink(bots[2], `${Q}&do=join`)
await blink(bots[2], `${Q}&do=join`, false)
await blink(funder, `${Q}&do=pay`, false)
await blink(funder, `${Q}&do=join`)
const c = await G.fetchCircle(rpc, circle)
console.log(`  circle status ${G.CircleStatus[c.data.status]}, roster ${c.data.roster.map((r) => r.wallet.slice(0, 4)).join(' â†’ ')}`)

console.log('\nâ€” bot1 turns auto-pay on (SPL approve to the circle PDA); bot2 does not')
await send(bots[1], [getApproveInstruction({ source: await ata(bots[1].address), delegate: circle, owner: bots[1], amount: 40n * U })], 'bot1 approve 4 rounds')

console.log('\nâ€” Solana Pay / blink remittance: funder pays for bot1 (auto-collect) and bot2 (transfer only)')
const before2 = (await fetchToken(rpc, await ata(bots[2].address))).data.amount
await blink(funder, `${Q}&do=remit&member=${bots[1].address}`)
await blink(funder, `${Q}&do=remit&member=${bots[2].address}`)
const after2 = (await fetchToken(rpc, await ata(bots[2].address))).data.amount
console.log(`  bot2 USDC ${Number(before2) / 1e6} â†’ ${Number(after2) / 1e6}`)
await blink(funder, `${Q}&do=remit&member=${bots[1].address}`, false)

console.log('\nâ€” members pay their own round')
await blink(funder, `${Q}&do=pay`)
await blink(bots[2], `${Q}&do=pay`)
await blink(bots[0], `${Q}&do=pay`)
await blink(bots[0], `${Q}&do=pay`, false)
await blink(funder, `${Q}&do=run`, false)

const c2 = await G.fetchCircle(rpc, circle)
const wait = Number(c2.data.roundStart + c2.data.roundSecs) - Math.floor(Date.now() / 1000) + 3
console.log(`\nâ€” round 1 paid ${c2.data.paidCount}/${c2.data.memberCount}; waiting ${wait}s for the deadline, then "Run the circle"`)
await sleep(Math.max(0, wait) * 1000)
const winner = c2.data.roster[0].wallet
const wb = (await fetchToken(rpc, await ata(winner))).data.amount
await blink(funder, `${Q}&do=run`)
const wa = (await fetchToken(rpc, await ata(winner))).data.amount
const c3 = await G.fetchCircle(rpc, circle)
console.log(`  winner ${winner.slice(0, 4)} USDC ${Number(wb) / 1e6} â†’ ${Number(wa) / 1e6}; circle now round ${c3.data.currentRound + 1}`)
const card: any = await (await fetch(`${BASE}${Q}`)).json()
console.log('\nGET card actions:', card.links.actions.map((a: any) => a.label).join(' | '))
console.log(`\nE2E OK Â· circle ${circle}`)
