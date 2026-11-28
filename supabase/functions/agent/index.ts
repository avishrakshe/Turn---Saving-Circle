// Circle Agent brain.
//  action "chat": Claude with three read-only tools over live devnet state. "Pay my share" returns an
//                 UNSIGNED contribution preview; the app shows the confirm sheet and the user signs with MWA.
//  action "tool": the same tools as an ElevenLabs Agent server-tool webhook (voice agent in 32 languages).
//  action "log":  stores a verifiable decision after checking its SPL Memo hash landed on devnet.
import { claude, MODEL } from '../_shared/claude.ts'
import { hasVoice, speak } from '../_shared/elevenlabs.ts'
import { admin, json, serve } from '../_shared/http.ts'
import { myCircles, rpc } from '../_shared/turn.ts'

const TOOLS = [
  {
    name: 'get_my_circles',
    description: "List the user's savings circles with status, round, their payout position, and whether they paid this round.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_next_due',
    description: 'Get the next payment the user owes: circle, amount in USDC, and deadline (ISO time).',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'prepare_contribution',
    description:
      'Prepare (never send) a contribution of what the user owes in one circle. Returns a preview the user must review and sign in the app. Use when the user asks to pay their share.',
    input_schema: {
      type: 'object',
      properties: { circle: { type: 'string', description: 'Circle address, or part of its name' } },
      required: ['circle'],
      additionalProperties: false,
    },
  },
]

async function runTool(name: string, input: any, wallet: string) {
  const circles = await myCircles(wallet)
  if (name === 'get_my_circles') return { circles }
  if (name === 'get_next_due') {
    const due = circles.filter((c) => c.status === 'active' && !c.paidThisRound).sort((a, b) => (a.deadlineIso ?? '').localeCompare(b.deadlineIso ?? ''))
    return due[0] ?? { message: 'Nothing is due right now.' }
  }
  if (name === 'prepare_contribution') {
    const q = String(input?.circle ?? '').toLowerCase()
    const c = circles.find((x) => x.circle === input?.circle) ?? circles.find((x) => x.name.toLowerCase().includes(q)) ?? circles.find((x) => !x.paidThisRound)
    if (!c) return { error: 'No matching circle' }
    if (c.paidThisRound) return { message: `Already paid this round in ${c.name}.` }
    return { prepare: { circle: c.circle, amount: c.owedUnits }, preview: `${c.owedUsdc} USDC to the ${c.name} circle vault. The user must confirm and sign.` }
  }
  return { error: `unknown tool ${name}` }
}

async function chat(wallet: string, message: string, lang: string, currency: string) {
  const messages: any[] = [{ role: 'user', content: message }]
  let prepare: { circle: string; amount: string } | undefined
  const system = `You are the Circle Agent in Turn, a savings-circle app on Solana devnet (test USDC).
Reply in the user's language (code: ${lang}), in 1-3 short sentences. Amounts are USDC; the user's display currency is ${currency}.
Use the tools for any fact about their circles. You can only prepare payments; the user always reviews and signs.
Wallet: ${wallet}. Current time: ${new Date().toISOString()}.`
  for (let i = 0; i < 6; i++) {
    const res: any = await claude().beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system,
      tools: TOOLS,
      messages,
    } as any)
    if (res.stop_reason === 'refusal') return { text: 'Sorry, I cannot help with that.' }
    if (res.stop_reason !== 'tool_use') {
      const text = res.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join(' ').trim()
      return { text, prepare }
    }
    messages.push({ role: 'assistant', content: res.content })
    const results = []
    for (const b of res.content.filter((x: any) => x.type === 'tool_use')) {
      const out: any = await runTool(b.name, b.input, wallet).catch((e) => ({ error: String(e) }))
      if (out?.prepare) prepare = out.prepare
      results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out) })
    }
    messages.push({ role: 'user', content: results })
  }
  return { text: 'Sorry, that took too many steps.', prepare }
}

/** The decision hash must be in an SPL Memo of a confirmed devnet tx signed by `wallet`. */
async function verifyMemo(txSig: string, wallet: string, hash: string) {
  const tx: any = await rpc.getTransaction(txSig as any, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' } as any).send()
  if (!tx || tx.meta?.err) return false
  const keys: string[] = tx.transaction.message.accountKeys
  const signers = keys.slice(0, tx.transaction.message.header.numRequiredSignatures)
  const memoLogged = (tx.meta?.logMessages ?? []).some((l: string) => l.includes(hash))
  return signers.includes(wallet) && memoLogged
}

serve(async (body) => {
  const { action, wallet } = body
  if (typeof wallet !== 'string') return json({ error: 'wallet required' }, 400)

  if (action === 'chat') {
    const reply: any = await chat(wallet, String(body.message ?? ''), body.lang ?? 'en', body.currency ?? 'USD')
    if (hasVoice() && reply.text) {
      try {
        reply.audioUrl = await speak(reply.text, `agent/${wallet}-${Date.now()}`)
      } catch (e) {
        console.error(e)
      }
    }
    return json(reply)
  }

  if (action === 'tool') return json(await runTool(String(body.tool), body.input ?? {}, wallet))

  if (action === 'log') {
    const { kind, payload, hash, txSig } = body
    if (!(await verifyMemo(txSig, wallet, hash))) return json({ error: 'memo not found on-chain for this wallet' }, 400)
    const { error } = await admin().from('agent_log').upsert({ wallet, kind, payload, hash, tx_sig: txSig }, { onConflict: 'tx_sig' })
    if (error) throw error
    return json({ ok: true })
  }

  return json({ error: 'unknown action' }, 400)
})
