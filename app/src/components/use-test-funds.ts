import { createSolanaRpc, lamports } from '@solana/kit'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { useWallet } from '@/components/wallet'
import { useTx } from '@/components/use-tx'
import { CONFIG } from '@/lib/config'
import { useT } from '@/lib/prefs'
import { faucetIxs } from '@/lib/turn'
import { fmtUsdc } from '@/lib/money'

const MIN_SOL = 20_000_000n // 0.02 SOL covers fees + account rent for joining a circle
const PUBLIC_DEVNET = createSolanaRpc('https://api.devnet.solana.com')

/** Devnet: airdrop SOL if needed, then mint test USDC from the program's faucet. */
export function useTestFunds() {
  const { account, rpc } = useWallet()
  const { run } = useTx()
  const t = useT()
  const qc = useQueryClient()
  const [status, setStatus] = useState<'idle' | 'airdrop' | 'mint' | 'done' | 'needSol'>('idle')

  const get = useCallback(async () => {
    if (!account) return
    const addr = account.address
    setStatus('airdrop')
    let sol = BigInt((await rpc.getBalance(addr).send()).value)
    if (sol < MIN_SOL) {
      // The app's RPC provider may not serve airdrops; Solana's public devnet RPC is the fallback faucet.
      for (const faucet of [rpc, PUBLIC_DEVNET]) {
        try {
          await faucet.requestAirdrop(addr, lamports(1_000_000_000n)).send()
          for (let i = 0; i < 30 && sol < MIN_SOL; i++) {
            await new Promise((r) => setTimeout(r, 1000))
            sol = BigInt((await rpc.getBalance(addr).send()).value)
          }
          if (sol >= MIN_SOL) break
        } catch {
          // rate limited or unsupported: try the next faucet
        }
      }
    }
    if (sol < MIN_SOL) {
      setStatus('needSol')
      return
    }
    setStatus('mint')
    const sig = await run(
      { title: t('getTestFunds'), amount: fmtUsdc(CONFIG.faucetAmount), recipient: addr },
      () => faucetIxs(addr, CONFIG.faucetAmount),
      { quiet: true },
    )
    setStatus(sig ? 'done' : 'idle')
    qc.invalidateQueries({ queryKey: ['balances'] })
  }, [account, qc, rpc, run, t])

  return { get, status }
}
