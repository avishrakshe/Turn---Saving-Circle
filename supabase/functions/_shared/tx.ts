// Builds unsigned v0 transactions for a wallet to sign (Solana Actions / Solana Pay transaction requests).
// The compute-unit limit comes from simulating the exact transaction (@solana-program/compute-budget), and the
// priority fee from recent fees paid on the same writable accounts. A failing simulation is reported in plain
// language before the wallet ever sees the transaction.
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  isSolanaError,
  isWritableRole,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT,
  SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS,
  type Address,
  type Instruction,
} from 'npm:@solana/kit@^8.6.0'
import {
  estimateComputeUnitLimitFactory,
  updateOrAppendSetComputeUnitLimitInstruction,
  updateOrAppendSetComputeUnitPriceInstruction,
} from 'npm:@solana-program/compute-budget@^0.20.0'
import { getTurnErrorMessage } from './generated/index.ts'
import { rpc } from './turn.ts'

const estimateComputeUnitLimit = estimateComputeUnitLimitFactory({ rpc })

/** A failure the wallet owner can act on (shown in the blink / wallet as the error message). */
export class UserError extends Error {}

/** 75th percentile of recent non-zero priority fees on these writable accounts (micro-lamports per CU). */
async function priorityFee(ixs: Instruction[]): Promise<bigint> {
  const writable = [...new Set(ixs.flatMap((ix) => (ix.accounts ?? []).filter((a) => isWritableRole(a.role)).map((a) => a.address)))].slice(0, 128)
  try {
    const fees = (await rpc.getRecentPrioritizationFees(writable).send()).map((f) => BigInt(f.prioritizationFee)).filter((f) => f > 0n)
    if (!fees.length) return 0n
    fees.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    return fees[Math.floor(fees.length * 0.75)]
  } catch {
    return 0n
  }
}

/** Walks a @solana/kit error (and its causes) and returns a sentence a member understands. */
export function explainTxError(e: unknown): string {
  for (let err: unknown = e, depth = 0; err && depth < 6; err = (err as { cause?: unknown }).cause, depth++) {
    if (!isSolanaError(err)) continue
    if (isSolanaError(err, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) {
      const code = Number(err.context.code)
      if (code >= 6000 && code < 6100) {
        try {
          return getTurnErrorMessage(code as Parameters<typeof getTurnErrorMessage>[0])
        } catch {
          /* unknown code */
        }
      }
      if (code === 1) return 'Not enough test USDC in this wallet. Tap "Get 500 test USDC" first.'
    }
    if (
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND) ||
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE) ||
      isSolanaError(err, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT) ||
      isSolanaError(err, SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS)
    ) {
      return 'This wallet needs a little devnet SOL for fees. Get some free at https://faucet.solana.com (switch your wallet to devnet).'
    }
  }
  const msg = e instanceof Error ? e.message : String(e)
  return msg.length > 200 ? msg.slice(0, 200) + '…' : msg
}

/** Unsigned, base64 wire transaction with the wallet as fee payer, sized by simulation. */
export async function buildUnsignedTx(feePayer: Address, ixs: Instruction[]): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  let units: number
  try {
    units = await estimateComputeUnitLimit(message)
  } catch (e) {
    throw new UserError(explainTxError(e))
  }
  const price = await priorityFee(ixs)
  // 15% headroom over the simulated cost: state can change between simulation and landing.
  let sized = updateOrAppendSetComputeUnitLimitInstruction(Math.ceil(units * 1.15) + 1_000, message)
  if (price > 0n) sized = updateOrAppendSetComputeUnitPriceInstruction(price as never, sized)
  return getBase64EncodedWireTransaction(compileTransaction(sized))
}
