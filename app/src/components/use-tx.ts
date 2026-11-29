import type { Instruction } from '@solana/kit'
import { useQueryClient } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { useCallback, useState } from 'react'
import { Alert } from 'react-native'
import { useConfirm, type ConfirmDetails } from '@/components/confirm'
import { useWallet } from '@/components/wallet'
import { CONFIG } from '@/lib/config'
import { useT } from '@/lib/prefs'
import { explainError } from '@/lib/turn'

/** confirm sheet → biometrics → wallet signs → wait for confirmation → refresh queries. */
export function useTx() {
  const { send } = useWallet()
  const confirm = useConfirm()
  const qc = useQueryClient()
  const t = useT()
  const [busy, setBusy] = useState(false)

  const run = useCallback(
    async (details: ConfirmDetails | null, build: () => Promise<Instruction[]>, opts: { quiet?: boolean } = {}) => {
      if (details && !(await confirm(details))) return null
      setBusy(true)
      try {
        const ixs = await build()
        const sig = await send(ixs)
        qc.invalidateQueries()
        if (!opts.quiet) {
          Alert.alert(t('success'), details?.title ?? '', [
            { text: t('viewOnExplorer'), onPress: () => Linking.openURL(CONFIG.explorer(`tx/${sig}`)) },
            { text: t('done') },
          ])
        }
        return sig
      } catch (e) {
        // Always visible in `adb logcat ReactNativeJS:V` for on-device debugging.
        const err = e as { name?: string; message?: string; context?: unknown; cause?: unknown }
        console.warn('[turn:tx] failed', err?.name, err?.message, JSON.stringify(err?.context ?? null, (_k, v) => (typeof v === 'bigint' ? String(v) : v)), String(err?.cause ?? ''))
        const msg = explainError(e)
        Alert.alert(t('error'), msg === 'Cancelled.' ? 'The wallet closed without signing. If you approved it, try again and choose the same wallet with "Always".' : msg)
        return null
      } finally {
        setBusy(false)
      }
    },
    [confirm, qc, send, t],
  )

  return { run, busy }
}
