import { address } from '@solana/kit'
import { TURN_PROGRAM_ADDRESS } from '@/generated'

/**
 * Build-time values, cleaned. A byte-order mark picked up when CI secrets were piped in from Windows once turned
 * 'https://...' into '<BOM>https://...', and the wallet provider crashed at startup trying to open a WebSocket.
 * Strip byte-order marks, zero-width spaces and whitespace from every value before use.
 */
const STRAY = new RegExp(`[${String.fromCharCode(0xfeff, 0x200b)}\\s]+`, 'g')
const clean = (v: string | undefined) => (v ?? '').replace(STRAY, '')
const RPC_URL = clean(process.env.EXPO_PUBLIC_RPC_URL) || 'https://api.devnet.solana.com'
const SUPABASE_URL = clean(process.env.EXPO_PUBLIC_SUPABASE_URL)

/** Everything in this file is public. Secrets live only in Supabase Edge Function secrets. */
export const CONFIG = {
  appName: 'Turn',
  /** MWA requires an absolute https identity URI; the wallet shows its host in the consent sheet. */
  identityUri: 'https://github.com/avishrakshe/Turn---Saving-Circle',
  chain: 'solana:devnet' as const,
  rpcUrl: RPC_URL,
  /** WebSocket endpoint for live account updates; same host as the RPC (Helius and the public devnet both serve it). */
  wsUrl: clean(process.env.EXPO_PUBLIC_WS_URL) || RPC_URL.replace(/^http/, 'ws'),
  /** Public website (site/), which hosts the browser Blink client at /try. */
  siteUrl: 'https://turn-savings-circle.vercel.app',
  /** Public Solana Actions / Solana Pay endpoint (supabase/functions/actions). Empty when the backend is not configured. */
  actionsUrl: SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/actions` : '',
  explorer: (path: string) => `https://explorer.solana.com/${path}?cluster=devnet`,
  programId: TURN_PROGRAM_ADDRESS,
  /** Optional backend. When unset, features that need it are hidden (never faked). */
  supabaseUrl: SUPABASE_URL,
  supabaseAnonKey: clean(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  memoProgram: address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
  usdcDecimals: 6,
  faucetAmount: 500_000_000n, // 500 test USDC
}

export const hasBackend = () => Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey)
