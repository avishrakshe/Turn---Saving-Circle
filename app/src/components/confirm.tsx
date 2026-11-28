// Confirm-before-sign: every transaction shows what it does (amount, circle, recipient) and asks for
// biometrics before the wallet is opened. Devices without enrolled biometrics (e.g. a fresh
// emulator) skip the fingerprint step but still get the confirm sheet.
import * as LocalAuthentication from 'expo-local-authentication'
import { createContext, PropsWithChildren, useCallback, useContext, useRef, useState } from 'react'
import { Modal, View } from 'react-native'
import { Button, Card, Divider, Icon, KV, Row, T } from '@/components/ui'
import { useT } from '@/lib/prefs'
import { radius, space, usePalette } from '@/lib/theme'

export type ConfirmDetails = {
  title: string
  amount?: string
  circle?: string
  recipient?: string
  lines?: string[]
}

type Ctx = (d: ConfirmDetails) => Promise<boolean>
const ConfirmCtx = createContext<Ctx>(async () => true)
export const useConfirm = () => useContext(ConfirmCtx)

export async function biometricGate(prompt: string): Promise<boolean> {
  try {
    const [hw, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()])
    if (!hw || !enrolled) return true
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, disableDeviceFallback: false })
    return r.success
  } catch {
    return true
  }
}

export function ConfirmProvider({ children }: PropsWithChildren) {
  const p = usePalette()
  const t = useT()
  const [details, setDetails] = useState<ConfirmDetails | null>(null)
  const resolver = useRef<(ok: boolean) => void>(() => {})

  const ask = useCallback<Ctx>(
    (d) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve
        setDetails(d)
      }),
    [],
  )

  const finish = async (ok: boolean) => {
    if (ok) ok = await biometricGate(t('biometricPrompt'))
    setDetails(null)
    resolver.current(ok)
  }

  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal visible={!!details} transparent animationType="slide" statusBarTranslucent onRequestClose={() => finish(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: p.scrim }}>
          <View style={{ backgroundColor: p.paper, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl, gap: space.lg }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: p.lineStrong }} />
            <Row gap={8}>
              <Icon name="shield" size={16} color={p.green} />
              <T v="label" muted>{t('confirmTitle')}</T>
            </Row>
            <T v="title">{details?.title}</T>
            <Card style={{ gap: 2 }}>
              {details?.amount ? <KV k={t('amount')} v={details.amount} strong /> : null}
              {details?.circle ? <KV k={t('circle')} v={details.circle} /> : null}
              {details?.recipient ? (
                <View style={{ gap: 4, paddingTop: 8 }}>
                  <T v="label" muted>{t('recipient')}</T>
                  <T v="small">{details.recipient}</T>
                </View>
              ) : null}
              {details?.lines?.length ? <Divider /> : null}
              {details?.lines?.map((l) => (
                <Row key={l} gap={8} style={{ alignItems: 'flex-start', paddingVertical: 2 }}>
                  <Icon name="check" size={14} color={p.inkMuted} />
                  <T v="small" muted style={{ flex: 1 }}>{l}</T>
                </Row>
              ))}
            </Card>
            <Button testID="confirm-sign" icon="unlock" title={t('confirmAndSign')} onPress={() => finish(true)} />
            <Button title={t('cancel')} kind="ghost" onPress={() => finish(false)} />
          </View>
        </View>
      </Modal>
    </ConfirmCtx.Provider>
  )
}
