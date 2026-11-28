// Firecrawl monitors a public exchange-rate page and upserts fx_rates. Run on a schedule (pg_cron, see README).
import { scrapeJsonWithSource } from '../_shared/firecrawl.ts'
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

/** How the source table names each currency (x-rates spelling). A currency the page does not name is never accepted. */
const NAMES: Record<string, string> = {
  GBP: 'British Pound', AED: 'Emirati Dirham', MXN: 'Mexican Peso', ZAR: 'South African Rand', INR: 'Indian Rupee',
  PKR: 'Pakistani Rupee', PHP: 'Philippine Peso', IDR: 'Indonesian Rupiah', CNY: 'Chinese Yuan Renminbi', KRW: 'South Korean Won',
  EUR: 'Euro', KES: 'Kenyan Shilling', GHS: 'Ghanaian Cedi', NGN: 'Nigerian Naira', ETB: 'Ethiopian Birr',
  XAF: 'Central African CFA', XOF: 'West African CFA',
}

/** The first number after the currency's name on its table row (x-rates: units per 1 USD; the second column is the inverse). */
function rateOnPage(markdown: string, currency: string): number | null {
  const name = NAMES[currency]
  if (!name) return null
  for (const line of markdown.split('\n')) {
    const at = line.indexOf(name)
    if (at < 0) continue
    const m = line.slice(at + name.length).match(/\d[\d,]*(?:\.\d+)?/)
    if (m) return Number(m[0].replaceAll(',', ''))
  }
  return null
}

serve(async () => {
  const { json: data, markdown } = await scrapeJsonWithSource<{ rates: { currency: string; units_per_usd: number }[] }>(
    SOURCE,
    `Extract how many units of each currency equal 1 US dollar. Use ISO 4217 codes. Include: ${WANT.join(', ')}. ` +
      'Only include currencies that appear in the table on this page. Never estimate or fill in a currency that is not listed.',
    SCHEMA,
  )
  // The extractor can invent or mislabel rates (it gave KES, NGN and XAF values though the page lists none of them).
  // Keep a rate only if the page prints that number on that currency's own row; the app uses its fallback for the rest.
  const grounded = (r: { currency: string; units_per_usd: number }) => {
    const v = rateOnPage(markdown, r.currency)
    return v !== null && Math.abs(v - r.units_per_usd) / v < 1e-4
  }
  const now = new Date().toISOString()
  const all = (data?.rates ?? []).filter((r) => WANT.includes(r.currency) && r.units_per_usd > 0)
  const rows = all
    .filter(grounded)
    .map((r) => ({ currency: r.currency, usd_rate: r.units_per_usd, source_url: SOURCE, fetched_at: now }))
  const rejected = all.filter((r) => !grounded(r)).map((r) => r.currency)
  rows.push({ currency: 'USD', usd_rate: 1, source_url: SOURCE, fetched_at: now })
  const db = admin()
  const { error } = await db.from('fx_rates').upsert(rows)
  if (error) throw error
  // Drop rates this run could not confirm, so stale or invented values never outlive a refresh.
  const { error: delError } = await db.from('fx_rates').delete().lt('fetched_at', now)
  if (delError) throw delError
  return json({ updated: rows.length, rejected, source: SOURCE })
})
