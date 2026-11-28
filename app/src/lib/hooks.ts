import { createSolanaRpcSubscriptions, type Address, type RpcSubscriptions, type SolanaRpcSubscriptionsApi } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useWallet } from '@/components/wallet'
import { CONFIG } from './config'
import { getReputation, listMyCircles, listOpenCircles, loadCircle, reservePda, usdcBalance, vaultPda } from './turn'

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => BigInt(Math.floor(Date.now() / 1000)))
  useEffect(() => {
    const id = setInterval(() => setNow(BigInt(Math.floor(Date.now() / 1000))), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

export function useBalances(address?: Address) {
  const { rpc } = useWallet()
  return useQuery({
    enabled: !!address,
    queryKey: ['balances', address],
    refetchInterval: 15_000,
    queryFn: async () => {
      const [sol, usdc] = await Promise.all([
        rpc.getBalance(address!, { commitment: 'confirmed' }).send().then((r) => r.value),
        usdcBalance(rpc, address!).catch(() => 0n),
      ])
      return { sol: BigInt(sol), usdc }
    },
  })
}

export function useMyCircles(address?: Address) {
  const { rpc } = useWallet()
  return useQuery({ enabled: !!address, queryKey: ['my-circles', address], refetchInterval: 20_000, queryFn: () => listMyCircles(rpc, address!) })
}

export function useOpenCircles() {
  const { rpc } = useWallet()
  return useQuery({ queryKey: ['open-circles'], refetchInterval: 30_000, queryFn: () => listOpenCircles(rpc) })
}

let subscriptions: RpcSubscriptions<SolanaRpcSubscriptionsApi> | null = null
const getSubscriptions = () => (subscriptions ??= createSolanaRpcSubscriptions(CONFIG.wsUrl))

/**
 * Live updates over WebSocket (@solana/kit accountNotifications): the circle account and its vault/reserve.
 * Any change (a payment, auto-pay pull, payout, slash) refreshes the screen within a slot. Returns whether the
 * subscription is live; polling stays on as the fallback either way.
 */
export function useLiveCircle(address?: Address) {
  const qc = useQueryClient()
  const [live, setLive] = useState(false)
  useEffect(() => {
    if (!address) return
    const abort = new AbortController()
    let cancelled = false
    ;(async () => {
      try {
        const watched = [address, await vaultPda(address), await reservePda(address)]
        await Promise.all(
          watched.map(async (a) => {
            const stream = await getSubscriptions().accountNotifications(a, { commitment: 'confirmed', encoding: 'base64' }).subscribe({ abortSignal: abort.signal })
            if (!cancelled) setLive(true)
            // eslint-disable-next-line @typescript-eslint/no-unused-vars -- any notification means "state changed"
            for await (const _ of stream) {
              qc.invalidateQueries({ queryKey: ['circle', address] })
              qc.invalidateQueries({ queryKey: ['balances'] })
            }
          }),
        )
      } catch {
        if (!cancelled) setLive(false) // socket refused or dropped: polling keeps the screen fresh
      }
    })()
    return () => {
      cancelled = true
      abort.abort()
    }
  }, [address, qc])
  return live
}

export function useCircle(address?: Address) {
  const { rpc } = useWallet()
  const live = useLiveCircle(address)
  return useQuery({ enabled: !!address, queryKey: ['circle', address], refetchInterval: live ? 30_000 : 8_000, queryFn: () => loadCircle(rpc, address!) })
}

export function useReputation(address?: Address) {
  const { rpc } = useWallet()
  return useQuery({ enabled: !!address, queryKey: ['rep', address], queryFn: () => getReputation(rpc, address!) })
}

export function fmtWhen(unixSecs: bigint, now: bigint, timeZone: string) {
  const diff = Number(unixSecs - now)
  if (Math.abs(diff) < 3600) {
    const m = Math.floor(Math.abs(diff) / 60)
    const s = Math.abs(diff) % 60
    const txt = `${m}:${String(s).padStart(2, '0')}`
    return diff >= 0 ? `in ${txt}` : `${txt} ago`
  }
  try {
    return new Date(Number(unixSecs) * 1000).toLocaleString(undefined, { timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return new Date(Number(unixSecs) * 1000).toLocaleString()
  }
}

export function periodLabel(roundSecs: bigint) {
  const s = Number(roundSecs)
  if (s < 3600) return `${Math.round(s / 60)} min`
  if (s < 86_400) return `${Math.round(s / 3600)} h`
  if (s === 86_400) return 'day'
  if (s === 7 * 86_400) return 'week'
  if (s >= 28 * 86_400 && s <= 31 * 86_400) return 'month'
  return `${Math.round(s / 86_400)} days`
}
