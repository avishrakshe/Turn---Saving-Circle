// Compute budget for every transaction the app sends (@solana-program/compute-budget).
// The exact instructions are simulated first: the compute-unit limit is set to what they really use (+15%), and
// a priority fee is taken from what recent transactions paid on the same writable accounts. If the simulation
// fails, the error surfaces here, before the wallet opens, and explainError turns it into a sentence.
import { appendTransactionMessageInstructions, createTransactionMessage, isWritableRole, pipe, setTransactionMessageFeePayer, type Address, type Instruction } from '@solana/kit'
import { estimateComputeUnitLimitFactory, getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from '@solana-program/compute-budget'
import type { TurnRpc } from './turn'

async function priorityFee(rpc: TurnRpc, ixs: Instruction[]): Promise<bigint> {
  const writable = [...new Set(ixs.flatMap((ix) => (ix.accounts ?? []).filter((a) => isWritableRole(a.role)).map((a) => a.address)))].slice(0, 128)
  try {
    const fees = (await rpc.getRecentPrioritizationFees(writable).send()).map((f) => BigInt(f.prioritizationFee)).filter((f) => f > 0n)
    if (!fees.length) return 0n
    fees.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    return fees[Math.floor(fees.length * 0.75)] // p75: lands reliably without overpaying
  } catch {
    return 0n
  }
}

export async function withComputeBudget(rpc: TurnRpc, feePayer: Address, ixs: Instruction[]): Promise<Instruction[]> {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const [units, price] = await Promise.all([estimateComputeUnitLimitFactory({ rpc })(message), priorityFee(rpc, ixs)])
  return [
    getSetComputeUnitLimitInstruction({ units: Math.ceil(units * 1.15) + 1_000 }),
    ...(price > 0n ? [getSetComputeUnitPriceInstruction({ microLamports: price })] : []),
    ...ixs,
  ]
}
