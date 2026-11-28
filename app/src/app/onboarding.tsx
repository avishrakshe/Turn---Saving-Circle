import Clipboard from '@react-native-clipboard/clipboard'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import * as Linking from 'expo-linking'
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { Banner, Button, Card, Choice, Field, Icon, ListRow, Logo, Row, Screen, T, short } from '@/components/ui'
import { useTestFunds } from '@/components/use-test-funds'
import { useWallet } from '@/components/wallet'
import { useBalances } from '@/lib/hooks'
import { LANGUAGES, type Lang } from '@/lib/i18n'
import { CURRENCIES, fmtUsdc } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { explainError } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'

type Step = 'connect' | 'prefs' | 'funds'
const ORDER: Step[] = ['connect', 'prefs', 'funds']

export default function Onboarding() {
  const { prefs, update, t } = usePrefs()
  const { account, connect, connectSeeker, seekerAvailable } = useWallet()
  const [step, setStep] = useState<Step>(account ? 'prefs' : 'connect')
  const funds = useTestFunds()
  const balances = useBalances(account?.address)
  const p = usePalette()
  const idx = ORDER.indexOf(step)

  const doConnect = async (seeker = false) => {
    try {
      await (seeker ? connectSeeker() : connect())
      setStep('prefs')
    } catch (e) {
      const msg = explainError(e)
      if (!/cancel/i.test(msg)) Alert.alert(t('error'), msg)
    }
  }

  const finish = () => {
    update({ onboarded: true })
    router.replace('/')
  }

  const hasSol = (balances.data?.sol ?? 0n) >= 20_000_000n
  const hasUsdc = (balances.data?.usdc ?? 0n) > 0n

  const footer =
    step === 'connect' ? (
      <>
        <Button testID="connect-wallet" icon="link" title={t('connectWallet')} onPress={() => doConnect(false)} />
        {seekerAvailable ? <SeekerConnectButton onPress={() => doConnect(true)} style={{ height: 54 }} testID="connect-with-seeker" /> : null}
        <T v="small" faint style={{ textAlign: 'center' }}>{t('devnetNote')}</T>
      </>
    ) : step === 'prefs' ? (
      <Button title={t('continue')} icon="arrow-right" onPress={() => setStep('funds')} />
    ) : (
      <>
        <Button
          testID="get-test-funds"
          kind={funds.status === 'done' || hasUsdc ? 'primary' : 'accent'}
          icon={funds.status === 'done' || hasUsdc ? 'arrow-right' : 'download'}
          title={funds.status === 'done' || hasUsdc ? t('continue') : t('getTestFunds')}
          loading={funds.status === 'airdrop' || funds.status === 'mint'}
          onPress={funds.status === 'done' || hasUsdc ? finish : funds.get}
        />
        {funds.status !== 'done' && !hasUsdc ? <Button kind="ghost" title={t('skip')} onPress={finish} /> : null}
      </>
    )

  return (
    <Screen back={false} footer={footer}>
      {/* progress */}
      <Row gap={6} style={{ paddingTop: space.md }}>
        {ORDER.map((s, i) => (
          <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= idx ? p.green : p.paperSunk }} />
        ))}
      </Row>

      {step === 'connect' ? (
        <View style={{ gap: space.lg, paddingTop: space.xxl }}>
          <Logo size={72} />
          <T v="hero" style={{ fontSize: 50, lineHeight: 54 }}>{t('welcomeTitle')}</T>
          <T muted style={{ fontSize: 17, lineHeight: 25 }}>{t('welcomeBody')}</T>
          <Card tone="sunk" style={{ gap: 2 }}>
            <ListRow icon="users" title="Save with family, anywhere" subtitle="Everyone pays in USDC from their phone." />
            <ListRow icon="shield" title="A program holds the pot" subtitle="Default protection pays the others in full." />
            <ListRow icon="globe" title="Your language and currency" subtitle="Amounts in KES, INR, MXN… and reminders in 6 languages." />
          </Card>
          <T v="small" muted>{t('connectSub')}</T>
        </View>
      ) : null}

      {step === 'prefs' ? (
        <View style={{ gap: space.xl, paddingTop: space.lg }}>
          <View style={{ gap: 6 }}>
            <T v="label" muted>{t('step', { n: 2, total: 3 })}</T>
            <T v="display">Make it yours</T>
          </View>
          <View style={{ gap: space.sm }}>
            <T v="label" muted>{t('chooseLanguage')}</T>
            <Choice options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} value={prefs.lang} onChange={(v) => update({ lang: v as Lang })} />
          </View>
          <View style={{ gap: space.sm }}>
            <T v="label" muted>{t('chooseCurrency')}</T>
            <Choice scroll options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={prefs.currency} onChange={(v) => update({ currency: v })} />
          </View>
          <Field label={t('chooseTimezone')} value={prefs.timezone} onChangeText={(v) => update({ timezone: v })} autoCapitalize="none" />
        </View>
      ) : null}

      {step === 'funds' && account ? (
        <View style={{ gap: space.xl, paddingTop: space.lg }}>
          <View style={{ gap: 6 }}>
            <T v="label" muted>{t('step', { n: 3, total: 3 })}</T>
            <T v="display">{t('getTestFunds')}</T>
            <T muted>{t('getTestFundsBody')}</T>
          </View>
          <Card style={{ gap: 0, paddingVertical: 6 }}>
            <ListRow icon="key" title={t('wallet')} subtitle={short(account.address, 6)} right={<Icon name="copy" size={16} color={p.inkFaint} />} onPress={() => Clipboard.setString(account.address)} />
            <ListRow icon="zap" title={t('fundsSol')} subtitle={balances.data ? `${(Number(balances.data.sol) / 1e9).toFixed(3)} SOL` : '…'} right={<Icon name={hasSol ? 'check-circle' : 'circle'} size={20} color={hasSol ? p.success : p.inkFaint} />} />
            <ListRow icon="dollar-sign" title={t('fundsUsdc')} subtitle={balances.data ? fmtUsdc(balances.data.usdc) : '…'} right={<Icon name={hasUsdc ? 'check-circle' : 'circle'} size={20} color={hasUsdc ? p.success : p.inkFaint} />} />
          </Card>
          {funds.status === 'needSol' ? (
            <Banner tone="warning" text={t('airdropFailed')} action="faucet.solana.com" onAction={() => { Clipboard.setString(account.address); Linking.openURL('https://faucet.solana.com') }} />
          ) : null}
          {funds.status === 'done' ? <Banner tone="green" icon="check-circle" text={t('testFundsDone')} /> : null}
        </View>
      ) : null}
    </Screen>
  )
}
