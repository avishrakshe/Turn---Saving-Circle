import { env } from './http.ts'

const API = 'https://api.firecrawl.dev/v2'

async function post(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('FIRECRAWL_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok || data.success === false) throw new Error(`Firecrawl ${path}: ${res.status} ${JSON.stringify(data).slice(0, 300)}`)
  return data.data
}

export async function scrapeMarkdown(url: string): Promise<string> {
  const d = await post('/scrape', { url, formats: ['markdown'], onlyMainContent: true, timeout: 20000 })
  return (d?.markdown ?? '').slice(0, 12000)
}

export async function scrapeJson<T>(url: string, prompt: string, schema: Record<string, unknown>): Promise<T> {
  const d = await post('/scrape', { url, formats: [{ type: 'json', prompt, schema }], onlyMainContent: true, timeout: 30000 })
  return d?.json as T
}

/** JSON extraction plus the page markdown it came from, so callers can reject values the page never showed. */
export async function scrapeJsonWithSource<T>(url: string, prompt: string, schema: Record<string, unknown>): Promise<{ json: T; markdown: string }> {
  // maxAge: accept Firecrawl's cached copy only if under an hour old (its default can be days, too stale for rates).
  const d = await post('/scrape', { url, formats: ['markdown', { type: 'json', prompt, schema }], onlyMainContent: true, timeout: 30000, maxAge: 3_600_000 })
  return { json: d?.json as T, markdown: d?.markdown ?? '' }
}

export const extractUrls = (text: string) => [...new Set(text.match(/https?:\/\/[^\s<>"')]+/g) ?? [])].slice(0, 5)
