import { admin, env } from './http.ts'

/** ElevenLabs multilingual TTS → mp3 in Supabase Storage (bucket "voice") → public URL. */
export async function speak(text: string, key: string): Promise<string> {
  const voice = Deno.env.get('ELEVENLABS_VOICE_ID') ?? '21m00Tcm4TlvDq8ikWAM'
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
  })
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const sb = admin()
  const path = `${key}.mp3`
  const up = await sb.storage.from('voice').upload(path, bytes, { contentType: 'audio/mpeg', upsert: true })
  if (up.error) throw up.error
  return sb.storage.from('voice').getPublicUrl(path).data.publicUrl
}

export const hasVoice = () => Boolean(Deno.env.get('ELEVENLABS_API_KEY'))
