// Firecrawl scrapes every external link in an invite message; Claude classifies Ponzi patterns.
import { classify } from '../_shared/claude.ts'
import { extractUrls, scrapeMarkdown } from '../_shared/firecrawl.ts'
import { admin, json, serve } from '../_shared/http.ts'

type Result = { risk: 'low' | 'medium' | 'high'; reasons: string[] }

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['risk', 'reasons'],
  properties: {
    risk: { type: 'string', enum: ['low', 'medium', 'high'] },
    reasons: { type: 'array', items: { type: 'string' } },
  },
}

const SYSTEM = `You check invitations to join a rotating savings circle (ROSCA: tanda, susu, chama, committee...).
A genuine circle only rotates members' own contributions: nobody earns more than they pay in.
Flag Ponzi or scam patterns: guaranteed or high returns, "double your money", recruitment bonuses or levels,
no named organiser, pressure or urgency, payment to a personal account instead of the circle, requests for
seed phrases or private keys. Write 1-4 short, plain-language reasons a non-expert understands. If the pages
look like an ordinary group or explain nothing suspicious, say so and return low.`

serve(async ({ circle, text }) => {
  if (typeof text !== 'string' || !text.trim()) return json({ error: 'text required' }, 400)
  const urls = extractUrls(text)
  const pages: string[] = []
  for (const u of urls) {
    try {
      pages.push(`URL: ${u}\n${await scrapeMarkdown(u)}`)
    } catch (e) {
      pages.push(`URL: ${u}\n(could not be fetched: ${(e as Error).message.slice(0, 120)})`)
    }
  }
  const result = await classify<Result>(
    SYSTEM,
    `Invite message:\n"""${text.slice(0, 4000)}"""\n\nLinked pages (scraped with Firecrawl):\n${pages.join('\n\n---\n\n') || '(no links)'}`,
    SCHEMA,
  )
  const out = { ...result, urls }
  if (typeof circle === 'string') {
    await admin().from('circles_meta').upsert({ circle_pda: circle, scam_check: out, invite_url: urls[0] ?? null, updated_at: new Date().toISOString() })
  }
  return json(out)
})
