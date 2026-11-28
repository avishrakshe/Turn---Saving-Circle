import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CONFIG, hasBackend } from './config'

let client: SupabaseClient | null = null

/** Returns null when the backend is not configured: callers must hide the feature, never fake it. */
export function getSupabase(): SupabaseClient | null {
  if (!hasBackend()) return null
  if (!client) {
    client = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  }
  return client
}

export async function callFunction<T>(name: string, body: unknown): Promise<T> {
  const sb = getSupabase()
  if (!sb) throw new Error('Turn backend not configured')
  const { data, error } = await sb.functions.invoke(name, { body: body as Record<string, unknown> })
  if (error) throw error
  return data as T
}
