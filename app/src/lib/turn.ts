// On-chain layer: PDAs, reads and instruction builders for the `turn` program,
// all on top of the Codama-generated client in src/generated.
import {
  type Address,
  type Instruction,
  type Rpc,
  type SolanaRpcApi,
  createNoopSigner,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Encoder,
  getProgramDerivedAddress,
  getU64Encoder,
  isSolanaError,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS,
  SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT,
} from '@solana/kit'
import {
  TOKEN_PROGRAM_ADDRESS,
  decodeToken,
  findAssociatedTokenPda,
  getApproveInstruction,
  getRevokeInstruction,
} from '@solana-program/token'
import { getAddMemoInstruction } from '@solana-program/memo'
import {
  TURN_PROGRAM_ADDRESS,
  CIRCLE_DISCRIMINATOR,
  MEMBER_DISCRIMINATOR,
  CircleStatus,
  PayoutMode,
  type Circle,
  type Member,
  type Reputation,
  getCircleDecoder,
  getMemberDecoder,
  fetchMaybeCircle,
  fetchAllMaybeMember,
  fetchAllMaybeReputation,
  fetchMaybeReputation,
  getCreateCircleInstructionAsync,
  getJoinInstructionAsync,
  getContributeInstructionAsync,
  getCollectInstructionAsync,
  getPayoutInstructionAsync,
  getCoverShortfallInstructionAsync,
  getSlashInstructionAsync,
  getReleaseHoldbackInstructionAsync,
  getCloseCircleInstructionAsync,
  getSettleMemberInstructionAsync,
  getFaucetMintInstructionAsync,
  getTurnErrorMessage,
} from '@/generated'

export type TurnRpc = Rpc<SolanaRpcApi>
export { CircleStatus, PayoutMode }
export type { Circle, Member, Reputation }

const enc = getAddressEncoder()
const PROGRAM = TURN_PROGRAM_ADDRESS
const b58 = getBase58Decoder()

// ───────── PDAs ─────────
const pda = async (seeds: (string | Uint8Array)[]) =>
  (await getProgramDerivedAddress({ programAddress: PROGRAM, seeds: seeds as any }))[0]

export const circlePda = (creator: Address, id: bigint) => pda(['circle', enc.encode(creator) as Uint8Array, getU64Encoder().encode(id) as Uint8Array])
export const memberPda = (circle: Address, wallet: Address) => pda(['member', enc.encode(circle) as Uint8Array, enc.encode(wallet) as Uint8Array])
export const repPda = (wallet: Address) => pda(['rep', enc.encode(wallet) as Uint8Array])
export const vaultPda = (circle: Address) => pda(['vault', enc.encode(circle) as Uint8Array])
export const reservePda = (circle: Address) => pda(['reserve', enc.encode(circle) as Uint8Array])
export const mintPda = () => pda(['usdc'])

export async function ataOf(owner: Address) {
  const [ata] = await findAssociatedTokenPda({ owner, mint: await mintPda(), tokenProgram: TOKEN_PROGRAM_ADDRESS })
  return ata
}

const signer = (a: Address) => createNoopSigner(a)

// ───────── reads ─────────
export type TokenInfo = { amount: bigint; delegate: Address | null; delegatedAmount: bigint; exists: boolean }

export async function getTokenInfos(rpc: TurnRpc, accounts: Address[]): Promise<TokenInfo[]> {
  if (!accounts.length) return []
  const { value } = await rpc.getMultipleAccounts(accounts, { encoding: 'base64' }).send()
  return value.map((acc, i) => {
    if (!acc) return { amount: 0n, delegate: null, delegatedAmount: 0n, exists: false }
    const data = getBase64Encoder().encode(acc.data[0])
    const tok = decodeToken({
      address: accounts[i],
      data: data as Uint8Array,
      executable: acc.executable,
      lamports: acc.lamports,
      programAddress: acc.owner,
      space: BigInt(data.length),
      exists: true,
    } as any)
    const d = tok.data
    return {
      amount: d.amount,
      delegate: d.delegate.__option === 'Some' ? d.delegate.value : null,
      delegatedAmount: d.delegatedAmount,
      exists: true,
    }
  })
}

export async function usdcBalance(rpc: TurnRpc, owner: Address) {
  const [info] = await getTokenInfos(rpc, [await ataOf(owner)])
  return info.amount
}

export type CircleView = {
  address: Address
  circle: Circle
  members: (Member & { address: Address; wallet: Address; position: number })[]
  reps: Record<string, Reputation | null>
  vault: bigint
  reserve: bigint
  tokens: Record<string, TokenInfo>
}

export async function loadCircle(rpc: TurnRpc, address: Address): Promise<CircleView | null> {
  const acc = await fetchMaybeCircle(rpc, address)
  if (!acc.exists) return null
  const circle = acc.data
  const wallets = circle.roster.map((r) => r.wallet)
  const memberAddrs = await Promise.all(wallets.map((w) => memberPda(address, w)))
  const [members, reps] = await Promise.all([
    fetchAllMaybeMember(rpc, memberAddrs),
    fetchAllMaybeReputation(rpc, await Promise.all(wallets.map(repPda))),
  ])
  const atas = await Promise.all(wallets.map(ataOf))
  const [vaultAddr, reserveAddr] = await Promise.all([vaultPda(address), reservePda(address)])
  const infos = await getTokenInfos(rpc, [vaultAddr, reserveAddr, ...atas])
  const tokens: Record<string, TokenInfo> = {}
  wallets.forEach((w, i) => (tokens[w] = infos[i + 2]))
  return {
    address,
    circle,
    members: members
      .map((m, i) => (m.exists ? { ...m.data, address: m.address, wallet: wallets[i], position: i } : null))
      .filter(Boolean) as CircleView['members'],
    reps: Object.fromEntries(wallets.map((w, i) => [w, reps[i].exists ? reps[i].data : null])),
    vault: infos[0].amount,
    reserve: infos[1].amount,
    tokens,
  }
}

const STATUS_OFFSET = 122 // byte offset of Circle.status (see program/programs/turn/src/state.rs)

async function programAccounts(rpc: TurnRpc, filters: any[]) {
  const res = await rpc.getProgramAccounts(PROGRAM, { encoding: 'base64', filters } as any).send()
  return res as unknown as { pubkey: Address; account: { data: [string, string] } }[]
}

/** Circles still forming (open seats), newest first. */
export async function listOpenCircles(rpc: TurnRpc) {
  const rows = await programAccounts(rpc, [
    { memcmp: { offset: 0n, bytes: b58.decode(CIRCLE_DISCRIMINATOR), encoding: 'base58' } },
    { memcmp: { offset: BigInt(STATUS_OFFSET), bytes: '1', encoding: 'base58' } },
  ])
  return rows
    .map((r) => ({ address: r.pubkey, circle: getCircleDecoder().decode(getBase64Encoder().encode(r.account.data[0])) }))
    .sort((a, b) => Number(b.circle.createdAt - a.circle.createdAt))
}

/** Circles this wallet is a member of. */
export async function listMyCircles(rpc: TurnRpc, wallet: Address) {
  const rows = await programAccounts(rpc, [
    { memcmp: { offset: 0n, bytes: b58.decode(MEMBER_DISCRIMINATOR), encoding: 'base58' } },
    { memcmp: { offset: 40n, bytes: wallet, encoding: 'base58' } },
  ])
  const members = rows.map((r) => getMemberDecoder().decode(getBase64Encoder().encode(r.account.data[0])))
  const views = await Promise.all(members.map((m) => loadCircle(rpc, m.circle)))
  return views.filter(Boolean) as CircleView[]
}

export async function getReputation(rpc: TurnRpc, wallet: Address) {
  const r = await fetchMaybeReputation(rpc, await repPda(wallet))
  return r.exists ? r.data : null
}

/** Simple 0–1000 score for display (mirrors the on-chain ordering weights). */
export function turnScore(rep: Reputation | null) {
  if (!rep) return 500
  const s = 500 + rep.circlesCompleted * 60 + rep.onTime * 8 - rep.late * 15 - rep.defaults * 250
  return Math.max(0, Math.min(1000, s))
}

// ───────── derived state ─────────
export const nowSecs = () => BigInt(Math.floor(Date.now() / 1000))
export const deadlineOf = (c: Circle) => c.roundStart + c.roundSecs
export const hasPaid = (m: Member, round: number) => ((m.paidRounds >> BigInt(round)) & 1n) === 1n
export const partialFor = (m: Member, round: number) => (m.partialRound === round ? m.partialPaid : 0n)

export function owedNow(c: Circle, m: Member, now = nowSecs()) {
  if (c.status !== CircleStatus.Active || hasPaid(m, c.currentRound)) return 0n
  const late = now > deadlineOf(c) + c.graceSecs
  const fee = late ? (c.contribution * BigInt(c.lateFeeBps)) / 10_000n : 0n
  return c.contribution + fee - partialFor(m, c.currentRound)
}

// ───────── instruction builders ─────────
export async function faucetIxs(wallet: Address, amount: bigint) {
  const day = nowSecs() / 86_400n
  return [await getFaucetMintInstructionAsync({ user: signer(wallet), mint: await mintPda(), day, amount })]
}

export type NewCircle = {
  contribution: bigint
  maxMembers: number
  roundSecs: bigint
  localName: string
  verifiedSeeker: boolean
}

/** Protection parameters: holdback + reserve must cover a round-1 walk-away (enforced on-chain too). */
export function protectionFor(n: number) {
  const reserveBps = 2000
  const needed = Math.ceil((10_000 * Math.max(0, n - 2)) / n)
  const holdbackBps = Math.max(2000, needed - reserveBps)
  return { holdbackBps: Math.min(holdbackBps, 8000), reserveBps }
}

export async function createCircleIxs(wallet: Address, p: NewCircle) {
  const circleId = BigInt(Date.now())
  const circle = await circlePda(wallet, circleId)
  const { holdbackBps, reserveBps } = protectionFor(p.maxMembers)
  const ix = await getCreateCircleInstructionAsync({
    creator: signer(wallet),
    circle,
    mint: await mintPda(),
    creatorToken: await ataOf(wallet),
    circleId,
    contribution: p.contribution,
    maxMembers: p.maxMembers,
    roundSecs: p.roundSecs,
    payoutMode: PayoutMode.Fixed,
    holdbackBps,
    reserveBps,
    lateFeeBps: 500,
    graceSecs: p.roundSecs >= 86_400n ? 86_400n : p.roundSecs / 4n,
    localName: p.localName.slice(0, 24),
    verifiedSeeker: p.verifiedSeeker,
  })
  return { circle, ixs: [ix] as Instruction[] }
}

export async function joinIxs(wallet: Address, circle: Address, verifiedSeeker: boolean) {
  return [
    await getJoinInstructionAsync({
      joiner: signer(wallet),
      circle,
      member: await memberPda(circle, wallet),
      rep: await repPda(wallet),
      joinerToken: await ataOf(wallet),
      verifiedSeeker,
    }),
  ] as Instruction[]
}

export async function contributeIxs(wallet: Address, circle: Address, amount: bigint) {
  return [
    await getContributeInstructionAsync({
      payer: signer(wallet),
      circle,
      member: await memberPda(circle, wallet),
      payerToken: await ataOf(wallet),
      amount,
    }),
  ] as Instruction[]
}

export async function releaseIxs(wallet: Address, circle: Address) {
  return [
    await getReleaseHoldbackInstructionAsync({
      wallet: signer(wallet),
      circle,
      member: await memberPda(circle, wallet),
      walletToken: await ataOf(wallet),
    }),
  ] as Instruction[]
}

export async function approveAutopayIxs(wallet: Address, circle: Address, allowance: bigint) {
  return [getApproveInstruction({ source: await ataOf(wallet), delegate: circle, owner: signer(wallet), amount: allowance })] as Instruction[]
}

export async function revokeAutopayIxs(wallet: Address) {
  return [getRevokeInstruction({ source: await ataOf(wallet), owner: signer(wallet) })] as Instruction[]
}

export function memoIx(wallet: Address, text: string): Instruction {
  return getAddMemoInstruction({ memo: text, signers: [signer(wallet)] }) as Instruction
}

export type CrankStep = { kind: 'collect' | 'cover' | 'slash' | 'payout' | 'close' | 'settle'; who?: Address; ix: Instruction }

/**
 * Plans every permissionless step that is due right now, in the order the program needs them:
 * pull auto-payments → cover / slash after the deadline → pay out → close → settle.
 */
export async function planCrank(view: CircleView, caller: Address, now = nowSecs()): Promise<CrankStep[]> {
  const { circle: c, address } = view
  const steps: CrankStep[] = []
  const callerSigner = signer(caller)

  if (c.status === CircleStatus.Active) {
    const r = c.currentRound
    const deadline = deadlineOf(c)
    let satisfied = c.paidCount
    for (const m of view.members) {
      if (hasPaid(m, r)) continue
      const tok = view.tokens[m.wallet]
      const owed = owedNow(c, m, now)
      if (tok?.delegate === address && tok.delegatedAmount >= owed && tok.amount >= owed && owed > 0n) {
        steps.push({
          kind: 'collect',
          who: m.wallet,
          ix: await getCollectInstructionAsync({ caller: callerSigner, circle: address, member: m.address, memberToken: await ataOf(m.wallet) }),
        })
        satisfied++
        continue
      }
      if (now < deadline) continue
      if (!m.received) {
        steps.push({ kind: 'cover', who: m.wallet, ix: await getCoverShortfallInstructionAsync({ caller: callerSigner, circle: address, member: m.address }) })
        satisfied++
      } else if (now > deadline + c.graceSecs) {
        steps.push({
          kind: 'slash',
          who: m.wallet,
          ix: await getSlashInstructionAsync({ caller: callerSigner, circle: address, member: m.address, rep: await repPda(m.wallet) }),
        })
        satisfied++
      }
    }
    if (now >= deadline && satisfied >= c.memberCount) {
      const winner = c.roster[r].wallet
      steps.push({
        kind: 'payout',
        who: winner,
        ix: await getPayoutInstructionAsync({
          caller: callerSigner,
          circle: address,
          winnerMember: await memberPda(address, winner),
          winnerToken: await ataOf(winner),
        }),
      })
    }
  } else if (c.status === CircleStatus.Completed) {
    steps.push({ kind: 'close', ix: await getCloseCircleInstructionAsync({ caller: callerSigner, circle: address }) })
  } else if (c.status === CircleStatus.Closed) {
    for (const m of view.members) {
      if (m.settled) continue
      steps.push({
        kind: 'settle',
        who: m.wallet,
        ix: await getSettleMemberInstructionAsync({
          caller: callerSigner,
          circle: address,
          member: m.address,
          rep: await repPda(m.wallet),
          memberToken: await ataOf(m.wallet),
        }),
      })
    }
  }
  return steps
}

/** When the next permissionless step becomes possible (unix seconds), or null. */
export function nextStepAt(c: Circle): bigint | null {
  if (c.status !== CircleStatus.Active) return null
  return deadlineOf(c)
}

// ───────── errors ─────────
/** Turn / token / fee errors carried as @solana/kit SolanaErrors (codes survive production builds; messages do not). */
function explainSolanaError(e: unknown): string | null {
  for (let err: unknown = e, depth = 0; err && depth < 6; err = (err as { cause?: unknown }).cause, depth++) {
    if (isSolanaError(err, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) {
      const code = Number(err.context.code)
      if (code >= 6000 && code < 6100) {
        try {
          return getTurnErrorMessage(code as any)
        } catch {}
      }
      if (code === 1) return 'Not enough test USDC for this. Use "Get test funds" first.'
    }
    if (
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND) ||
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE) ||
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT) ||
      isSolanaError(err, SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS)
    ) {
      return 'Not enough devnet SOL for fees. Use "Get test funds" first.'
    }
  }
  return null
}

export function explainError(e: unknown): string {
  const decoded = explainSolanaError(e)
  if (decoded) return decoded
  // Production builds of @solana/kit only carry a numeric code; never show the "npx @solana/errors decode" hint.
  if (isSolanaError(e)) return `The transaction could not be completed (Solana error ${e.context.__code}). Please try again.`
  let msg: string
  try {
    msg = e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e, (_k, v) => (typeof v === 'bigint' ? String(v) : v))
  } catch {
    msg = String(e)
  }
  const hex = msg.match(/custom program error: 0x([0-9a-f]+)/i)
  const dec = msg.match(/"Custom":\s*(\d+)/) ?? msg.match(/Custom\((\d+)\)/)
  const code = hex ? parseInt(hex[1], 16) : dec ? Number(dec[1]) : null
  if (code !== null && code >= 6000 && code < 6100) {
    try {
      return getTurnErrorMessage(code as any)
    } catch {}
  }
  if (/insufficient (funds|lamports)|0x1\b/i.test(msg)) return 'Not enough SOL or USDC for this transaction. Use "Get test funds" first.'
  if (/cancel/i.test(msg)) return 'Cancelled.'
  return msg.length > 220 ? msg.slice(0, 220) + '…' : msg
}
