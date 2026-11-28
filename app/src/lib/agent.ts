// Circle Agent helpers: deterministic risk explainer, verifiable decision hashes, backend calls.
import * as Crypto from 'expo-crypto'
import { useMutation } from '@tanstack/react-query'
import { callFunction, getSupabase } from './supabase'
import type { CircleView } from './turn'

export type ScamResult = { risk: 'low' | 'medium' | 'high'; reasons: string[]; urls?: string[] }

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x))

/** sha256(canonical JSON of {input, output, ...}) → hex. Written on-chain via SPL Memo. */
export async function decisionHash(decision: unknown) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, canonical(decision))
}

/** Rules-based risk explainer shown before joining (works offline; the backend agent adds an LLM explanation). */
export function riskSummary(v: CircleView, scam: ScamResult | null) {
  const c = v.circle
  const reasons: string[] = []
  let score = 0
  const defaulters = v.members.filter((m) => (v.reps[m.wallet]?.defaults ?? 0) > 0).length
  const fresh = v.members.filter((m) => !v.reps[m.wallet] || (v.reps[m.wallet]!.circlesCompleted === 0 && v.reps[m.wallet]!.defaults === 0)).length
  if (defaulters) {
    score += 2 * defaulters
    reasons.push(`${defaulters} member(s) defaulted before. They are placed last in the payout order.`)
  }
  if (fresh === v.members.length) reasons.push('Everyone is new to Turn. Default protection still applies on-chain.')
  const protection = c.holdbackBps + c.reserveBps
  reasons.push(`A walk-away after receiving is covered by collateral + ${c.holdbackBps / 100}% holdback + ${c.reserveBps / 100}% reserve (${protection / 100}% of each pot).`)
  if (scam) {
    if (scam.risk === 'high') score += 4
    if (scam.risk === 'medium') score += 2
    reasons.push(`Invite link check: ${scam.risk}. ${scam.reasons[0] ?? ''}`.trim())
  }
  const level: 'low' | 'medium' | 'high' = score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low'
  return {
    input: {
      circle: v.address,
      contribution: c.contribution.toString(),
      members: c.maxMembers,
      joined: c.memberCount,
      defaulters,
      holdbackBps: c.holdbackBps,
      reserveBps: c.reserveBps,
      scam: scam?.risk ?? 'not-checked',
    },
    output: { level, reasons },
  }
}

export function useScamCheck() {
  return useMutation({
    mutationFn: (args: { circle: string; text: string }) => callFunction<ScamResult>('scam-check', args),
  })
}

/** Stores the decision + tx signature in agent_log (when the backend is configured). On-chain memo is the source of truth. */
export async function logDecision(row: { wallet: string; kind: string; payload: unknown; hash: string; txSig: string }) {
  try {
    const sb = getSupabase()
    if (!sb) return
    await callFunction('agent', { action: 'log', ...row, payload: JSON.parse(canonical(row.payload)) })
  } catch {
    // best effort
  }
}

export type AgentReply = {
  text: string
  audioUrl?: string
  /** "Pay my share": an unsigned contribution the app previews; the user signs with their wallet. */
  prepare?: { circle: string; amount: string }
}

export function askAgent(args: { wallet: string; message: string; lang: string; currency: string }) {
  return callFunction<AgentReply>('agent', { action: 'chat', ...args })
}
