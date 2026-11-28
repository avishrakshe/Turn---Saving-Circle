// Reads circle state from devnet with the Codama-generated decoders (copied by program/codama.ts).
import { address, createSolanaRpc, getBase58Decoder, getBase64Encoder, type Address } from 'npm:@solana/kit@^8.6.0'
import {
  MEMBER_DISCRIMINATOR,
  TURN_PROGRAM_ADDRESS,
  CircleStatus,
  fetchMaybeCircle,
  getMemberDecoder,
  type Circle,
  type Member,
} from './generated/index.ts'

export const rpc = createSolanaRpc(Deno.env.get('DEVNET_RPC_URL') ?? 'https://api.devnet.solana.com')

export type CircleSummary = {
  circle: string
  name: string
  status: string
  round: number
  rounds: number
  contributionUsdc: number
  myPosition: number
  paidThisRound: boolean
  owedUsdc: number
  owedUnits: string
  deadlineIso: string | null
  received: boolean
  heldBackUsdc: number
}

const STATUS = ['forming', 'active', 'completed', 'closed']
const usdc = (u: bigint) => Number(u) / 1e6

function owed(c: Circle, m: Member, now: bigint) {
  if (c.status !== CircleStatus.Active || ((m.paidRounds >> BigInt(c.currentRound)) & 1n) === 1n) return 0n
  const late = now > c.roundStart + c.roundSecs + c.graceSecs
  const fee = late ? (c.contribution * BigInt(c.lateFeeBps)) / 10_000n : 0n
  return c.contribution + fee - (m.partialRound === c.currentRound ? m.partialPaid : 0n)
}

export async function myCircles(wallet: string): Promise<CircleSummary[]> {
  const w = address(wallet)
  const rows = (await rpc
    .getProgramAccounts(TURN_PROGRAM_ADDRESS, {
      encoding: 'base64',
      filters: [
        { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(MEMBER_DISCRIMINATOR) as any, encoding: 'base58' } },
        { memcmp: { offset: 40n, bytes: w as any, encoding: 'base58' } },
      ],
    } as any)
    .send()) as unknown as { account: { data: [string, string] } }[]
  const now = BigInt(Math.floor(Date.now() / 1000))
  const out: CircleSummary[] = []
  for (const r of rows) {
    const m = getMemberDecoder().decode(getBase64Encoder().encode(r.account.data[0]))
    const acc = await fetchMaybeCircle(rpc, m.circle as Address)
    if (!acc.exists) continue
    const c = acc.data
    const o = owed(c, m, now)
    out.push({
      circle: m.circle,
      name: c.localName,
      status: STATUS[c.status],
      round: c.currentRound + 1,
      rounds: c.maxMembers,
      contributionUsdc: usdc(c.contribution),
      myPosition: c.roster.findIndex((x) => x.wallet === w) + 1,
      paidThisRound: o === 0n,
      owedUsdc: usdc(o),
      owedUnits: o.toString(),
      deadlineIso: c.status === CircleStatus.Active ? new Date(Number(c.roundStart + c.roundSecs) * 1000).toISOString() : null,
      received: m.received,
      heldBackUsdc: usdc(m.heldBack),
    })
  }
  return out
}
