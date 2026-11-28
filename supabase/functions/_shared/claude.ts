import Anthropic from 'npm:@anthropic-ai/sdk'
import { env } from './http.ts'

export const MODEL = 'claude-opus-5-5'
let client: Anthropic | null = null
export const claude = () => (client ??= new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') }))

/** One structured-output call: returns JSON matching `schema`. */
export async function classify<T>(system: string, user: string, schema: Record<string, unknown>): Promise<T> {
  const res = await claude().beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: user }],
  } as any)
  if (res.stop_reason === 'refusal') throw new Error('Model declined to classify this content')
  const text = res.content.find((b: any) => b.type === 'text') as any
  return JSON.parse(text?.text ?? '{}') as T
}
