// Transaction history, read straight from devnet: every transaction that touched your test-USDC account
// (payments, auto-pay pulls, payouts, refunds, faucet mints, family payments), labelled from the Turn
// instruction it contains, with the exact USDC change of your account and the circle it belongs to.
import { getBase58Encoder, type Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useWallet } from '@/components/wallet'
import { fetchAllMaybeCircle, identifyTurnInstruction, TURN_PROGRAM_ADDRESS, TurnInstruction } from '@/generated'
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { ataOf, type TurnRpc } from './turn'

export type Activity = {
  signature: string
  time: number | null // unix seconds
  kind: TurnInstruction | 'transfer' | 'approve' | 'revoke'
  label: string
  delta: bigint // USDC units: + received, - paid
  circle?: Address
  circleName?: string
  failed: boolean
}

const LABEL: Partial<Record<TurnInstruction, [string, string]>> = {
  // [label when money leaves you, label when money arrives]
  [TurnInstruction.Contribute]: ['Paid round', 'Paid round'],
  [TurnInstruction.Collect]: ['Auto-pay collected', 'Auto-pay collected'],
  [TurnInstruction.Join]: ['Joined · collateral locked', 'Joined'],
  [TurnInstruction.CreateCircle]: ['Created · collateral locked', 'Created circle'],
  [TurnInstruction.Payout]: ['Payout', 'Pot received'],
  [TurnInstruction.ReleaseHoldback]: ['Holdback', 'Holdback released'],
  [TurnInstruction.SettleMember]: ['Settlement', 'Refund at circle close'],
  [TurnInstruction.FaucetMint]: ['Test USDC', 'Test USDC from faucet'],
  [TurnInstruction.CoverShortfall]: ['Covered by reserve', 'Covered by reserve'],
  [TurnInstruction.Slash]: ['Collateral seized', 'Collateral seized'],
  [TurnInstruction.CloseCircle]: ['Circle closed', 'Circle closed'],
}

type RawTx = {
  blockTime: bigint | null
  meta: {
    err: unknown
    preTokenBalances?: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }[]
    postTokenBalances?: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }[]
  } | null
  transaction: { message: { accountKeys: string[]; instructions: { programIdIndex: number; accounts: number[]; data: string }[] } }
}

export async function loadHistory(rpc: TurnRpc, wallet: Address, limit = 30): Promise<Activity[]> {
  const ata = await ataOf(wallet)
  const sigs = await rpc.getSignaturesForAddress(ata, { limit }).send()
  const txs = (await Promise.all(
    sigs.map((s) => rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, encoding: 'json', commitment: 'confirmed' }).send().catch(() => null)),
  )) as unknown as (RawTx | null)[]
  const b58 = getBase58Encoder()

  const rows: Activity[] = []
  txs.forEach((tx, i) => {
    if (!tx) return
    const keys = tx.transaction.message.accountKeys
    const idx = keys.indexOf(ata)
    const pre = BigInt(tx.meta?.preTokenBalances?.find((b) => b.accountIndex === idx)?.uiTokenAmount.amount ?? '0')
    const post = BigInt(tx.meta?.postTokenBalances?.find((b) => b.accountIndex === idx)?.uiTokenAmount.amount ?? '0')
    const delta = post - pre
    // The Turn instruction that moved money for us (several can share one transaction, e.g. "Run the circle").
    let kind: Activity['kind'] = 'transfer'
    let circle: Address | undefined
    for (const ix of tx.transaction.message.instructions) {
      if (keys[ix.programIdIndex] !== TURN_PROGRAM_ADDRESS) continue
      try {
        const k = identifyTurnInstruction(b58.encode(ix.data))
        const touchesMe = ix.accounts.some((a) => keys[a] === ata)
        if (kind === 'transfer' || touchesMe) {
          kind = k
          if (k !== TurnInstruction.FaucetMint && k !== TurnInstruction.InitFaucet) circle = keys[ix.accounts[1]] as Address
        }
        if (touchesMe) break
      } catch {
        // not a Turn instruction we know
      }
    }
    // No money moved and no Turn instruction: an SPL Token approve/revoke on your account = auto-pay switched on/off.
    if (kind === 'transfer' && delta === 0n) {
      for (const ix of tx.transaction.message.instructions) {
        if (keys[ix.programIdIndex] !== TOKEN_PROGRAM_ADDRESS) continue
        const op = b58.encode(ix.data)[0]
        if (op === 4 || op === 5) kind = op === 4 ? 'approve' : 'revoke'
      }
    }
    const pair = kind === 'transfer' || kind === 'approve' || kind === 'revoke' ? null : LABEL[kind]
    const label = kind === 'approve' ? 'Auto-pay approved' : kind === 'revoke' ? 'Auto-pay revoked' : pair ? (delta >= 0n ? pair[1] : pair[0]) : delta >= 0n ? 'Received USDC' : 'Sent USDC'
    rows.push({ signature: sigs[i].signature, time: tx.blockTime === null ? null : Number(tx.blockTime), kind, label, delta, circle, failed: !!tx.meta?.err })
  })

  // Circle names, in one batch.
  const circles = [...new Set(rows.map((r) => r.circle).filter(Boolean))] as Address[]
  if (circles.length) {
    const accs = await fetchAllMaybeCircle(rpc, circles)
    const names = new Map(accs.map((a) => [a.address, a.exists ? a.data.localName || 'Circle' : 'Circle']))
    rows.forEach((r) => r.circle && (r.circleName = names.get(r.circle)))
  }
  return rows
}

export function useHistory(wallet?: Address) {
  const { rpc } = useWallet()
  return useQuery({ enabled: !!wallet, queryKey: ['history', wallet], refetchInterval: 30_000, queryFn: () => loadHistory(rpc, wallet!) })
}
