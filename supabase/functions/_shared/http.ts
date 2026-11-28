import { createClient } from 'npm:@supabase/supabase-js@^2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

export function serve(handler: (body: any, req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    try {
      const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}
      return await handler(body, req)
    } catch (e) {
      console.error(e)
      return json({ error: e instanceof Error ? e.message : String(e) }, 500)
    }
  })
}

export const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`Missing secret ${k}`)
  return v
}

/** Service-role client: Edge Functions only. Never shipped to the app. */
export const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
