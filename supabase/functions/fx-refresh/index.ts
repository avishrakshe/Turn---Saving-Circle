// Firecrawl monitors a public exchange-rate page and upserts fx_rates. Run on a schedule (pg_cron, see README).
import { scrapeJson } from '../_shared/firecrawl.ts'
import { admin, json, serve } from '../_shared/http.ts'

const SOURCE = Deno.env.get('FX_SOURCE_URL') ?? 'https://www.x-rates.com/table/?from=USD&amount=1'
const WANT = ['KES', 'GBP', 'AED', 'MXN', 'GHS', 'NGN', 'ZAR', 'INR', 'PKR', 'PHP', 'IDR', 'CNY', 'KRW', 'ETB', 'XAF', 'XOF', 'EUR']

const SCHEMA = {
  type: 'object',
  properties: {
    rates: {
      type: 'array',
      items: { type: 'object', properties: { currency: { type: 'string' }, units_per_usd: { type: 'number' } }, required: ['currency', 'units_per_usd'] },
    },
  },
  required: ['rates'],
}

serve(async () => {
  const data = await scrapeJson<{ rates: { currency: string; units_per_usd: number }[] }>(
    SOURCE,
    `Extract how many units of each currency equal 1 US dollar. Use ISO 4217 codes. Include: ${WANT.join(', ')} when listed.`,
    SCHEMA,
  )
  const now = new Date().toISOString()
  const rows = (data?.rates ?? [])
    .filter((r) => /^[A-Z]{3}$/.test(r.currency) && r.units_per_usd > 0)
    .map((r) => ({ currency: r.currency, usd_rate: r.units_per_usd, source_url: SOURCE, fetched_at: now }))
  rows.push({ currency: 'USD', usd_rate: 1, source_url: SOURCE, fetched_at: now })
  const { error } = await admin().from('fx_rates').upsert(rows)
  if (error) throw error
  return json({ updated: rows.length, source: SOURCE })
})
