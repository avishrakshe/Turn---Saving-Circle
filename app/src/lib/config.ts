import { address } from '@solana/kit'
import { TURN_PROGRAM_ADDRESS } from '@/generated'

/** Everything in this file is public. Secrets live only in Supabase Edge Function secrets. */
export const CONFIG = {
  appName: 'Turn',
  /** MWA requires an absolute https identity URI; the wallet shows its host in the consent sheet. */
  identityUri: 'https://github.com/avishrakshe/Turn---Saving-Circle',
  chain: 'solana:devnet' as const,
  rpcUrl: process.env.EXPO_PUBLIC_RPC_URL || 'https://api.devnet.solana.com',
  /** WebSocket endpoint for live account updates; same host as the RPC (Helius and the public devnet both serve it). */
  wsUrl: process.env.EXPO_PUBLIC_WS_URL || (process.env.EXPO_PUBLIC_RPC_URL || 'https://api.devnet.solana.com').replace(/^http/, 'ws'),
  /** Public website (site/), which hosts the browser Blink client at /try. */
  siteUrl: 'https://turn-savings-circle.vercel.app',
  /** Public Solana Actions / Solana Pay endpoint (supabase/functions/actions). Empty when the backend is not configured. */
  actionsUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ? `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/actions` : '',
  explorer: (path: string) => `https://explorer.solana.com/${path}?cluster=devnet`,
  programId: TURN_PROGRAM_ADDRESS,
  /** Optional backend. When unset, features that need it are hidden (never faked). */
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
  memoProgram: address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
  usdcDecimals: 6,
  faucetAmount: 500_000_000n, // 500 test USDC
}

export const hasBackend = () => Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey)
