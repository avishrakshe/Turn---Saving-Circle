import { useQuery } from '@tanstack/react-query'
import { getSupabase } from './supabase'

export const CURRENCIES = [
  'USD', 'KES', 'GBP', 'AED', 'MXN', 'GHS', 'NGN', 'ZAR', 'INR', 'PKR', 'PHP', 'IDR', 'CNY', 'KRW', 'ETB', 'XAF', 'XOF', 'EUR',
] as const

/**
 * Offline fallback (units of currency per 1 USD, rounded, late 2026). Shown with an "approx." label.
 * When the Turn backend is configured, live rates from `fx_rates` (Firecrawl fx-refresh) replace these.
 */
const FALLBACK: Record<string, number> = {
  USD: 1, KES: 129, GBP: 0.79, AED: 3.67, MXN: 18.4, GHS: 15.5, NGN: 1550, ZAR: 18.1, INR: 84.5, PKR: 280,
  PHP: 58.5, IDR: 16100, CNY: 7.25, KRW: 1390, ETB: 125, XAF: 610, XOF: 610, EUR: 0.93,
}

export type Rates = { rates: Record<string, number>; live: boolean }

export function useRates() {
  return useQuery<Rates>({
    queryKey: ['fx-rates'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const sb = getSupabase()
      if (!sb) return { rates: FALLBACK, live: false }
      const { data, error } = await sb.from('fx_rates').select('currency, usd_rate')
      if (error || !data?.length) return { rates: FALLBACK, live: false }
      const rates = { ...FALLBACK }
      for (const r of data) rates[r.currency] = Number(r.usd_rate)
      return { rates, live: true }
    },
    placeholderData: { rates: FALLBACK, live: false },
  })
}

export const toUsdc = (units: bigint) => Number(units) / 1e6
export const fromUsdc = (amount: number) => BigInt(Math.round(amount * 1e6))

export function fmtUsdc(units: bigint) {
  const v = toUsdc(units)
  return `${v.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC`
}

export function fmtLocal(units: bigint, currency: string, rates?: Rates) {
  const r = rates?.rates[currency]
  if (!r || currency === 'USD') return `$${toUsdc(units).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  const v = toUsdc(units) * r
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v)
  } catch {
    return `${v.toFixed(2)} ${currency}`
  }
}
