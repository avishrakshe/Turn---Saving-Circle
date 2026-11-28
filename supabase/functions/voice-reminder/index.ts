// Spoken payment reminder in the member's language (ElevenLabs multilingual TTS). Returns an audio URL when voice is configured.
import { hasVoice, speak } from '../_shared/elevenlabs.ts'
import { json, serve } from '../_shared/http.ts'
import { myCircles } from '../_shared/turn.ts'

const LINES: Record<string, (name: string, amount: string) => string> = {
  en: (n, a) => `Reminder: ${a} is due soon for your ${n} circle.`,
  es: (n, a) => `Recordatorio: pronto vence tu pago de ${a} para la tanda ${n}.`,
  sw: (n, a) => `Kumbusho: malipo ya ${a} kwa chama ${n} yanakaribia.`,
  hi: (n, a) => `याद दिलाना: आपकी ${n} कमेटी के लिए ${a} का भुगतान जल्द देय है।`,
  tl: (n, a) => `Paalala: malapit nang bayaran ang ${a} para sa ${n} paluwagan mo.`,
  ar: (n, a) => `تذكير: موعد دفع ${a} لجمعية ${n} يقترب.`,
}

serve(async ({ wallet, lang = 'en' }) => {
  if (typeof wallet !== 'string') return json({ error: 'wallet required' }, 400)
  const due = (await myCircles(wallet)).filter((c) => c.status === 'active' && !c.paidThisRound)
  if (!due.length) return json({ reminders: [] })
  const line = LINES[lang] ?? LINES.en
  const reminders = []
  for (const c of due.slice(0, 3)) {
    const text = line(c.name, `${c.owedUsdc} USDC`)
    // Without an ElevenLabs key the reminder is text only, like the agent's replies.
    const audioUrl = hasVoice() ? await speak(text, `reminders/${wallet}-${c.circle}-${c.round}-${lang}`) : undefined
    reminders.push({ circle: c.circle, text, audioUrl })
  }
  return json({ reminders })
})
