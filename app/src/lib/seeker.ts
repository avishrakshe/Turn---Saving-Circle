import type { Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { getSupabase } from './supabase'

/**
 * "Verified Seeker" badge. Verified server-side by the `verify-seeker` Edge Function
 * (Sign In With Solana + Seeker Genesis Token check on mainnet). A badge only: nothing is gated on it.
 */
export function useSeekerBadge(wallet?: Address) {
  return useQuery({
    enabled: !!wallet,
    queryKey: ['seeker-badge', wallet],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const sb = getSupabase()
      if (!sb) return false
      const { data } = await sb.from('public_badges').select('verified_seeker').eq('wallet', wallet!).maybeSingle()
      return Boolean(data?.verified_seeker)
    },
  })
}
