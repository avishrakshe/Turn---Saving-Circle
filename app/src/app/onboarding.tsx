import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import Clipboard from '@react-native-clipboard/clipboard'
import { router } from 'expo-router'
import * as Linking from 'expo-linking'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { Banner, Button, Card, Choice, Field, Row, T, Screen, short } from '@/components/ui'
import { useTestFunds } from '@/components/use-test-funds'
import { useWallet } from '@/components/wallet'
import { useBalances } from '@/lib/hooks'
import { LANGUAGES, type Lang } from '@/lib/i18n'
import { CURRENCIES, fmtUsdc } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { explainError } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'

export default function Onboarding() {
  const { prefs, update, t } = usePrefs()
  const { account, connect, connectSeeker, seekerAvailable } = useWallet()
  const [step, setStep] = useState<'connect' | 'prefs' | 'funds'>(account ? 'prefs' : 'connect')
  const funds = useTestFunds()
  const balances = useBalances(account?.address)
  const p = usePalette()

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

  return (
    <Screen>
      <View style={{ gap: space.sm, paddingTop: space.xl }}>
        <Row>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.marigold }} />
          <T v="display">Turn</T>
        </Row>
        <T v="title">{t('tagline')}</T>
        <T muted>{t('welcomeBody')}</T>
      </View>

      {step === 'connect' && (
        <Card>
          <Button testID="connect-wallet" title={t('connectWallet')} onPress={() => doConnect(false)} />
          {seekerAvailable ? <SeekerConnectButton onPress={() => doConnect(true)} style={{ height: 56 }} testID="connect-with-seeker" /> : null}
          <T v="small" muted>{t('connectHint')}</T>
        </Card>
      )}

      {step === 'prefs' && (
        <Card>
          <T v="heading">{t('chooseLanguage')}</T>
          <Choice options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} value={prefs.lang} onChange={(v) => update({ lang: v as Lang })} />
          <T v="heading">{t('chooseCurrency')}</T>
          <Choice options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={prefs.currency} onChange={(v) => update({ currency: v })} />
          <Field label={t('chooseTimezone')} value={prefs.timezone} onChangeText={(v) => update({ timezone: v })} autoCapitalize="none" />
          <Button title={t('continue')} onPress={() => setStep('funds')} />
        </Card>
      )}

      {step === 'funds' && account && (
        <Card>
          <T v="heading">{t('getTestFunds')}</T>
          <T muted>{t('getTestFundsBody')}</T>
          <T v="small" muted>
            {short(account.address, 6)} · {balances.data ? `${(Number(balances.data.sol) / 1e9).toFixed(3)} SOL · ${fmtUsdc(balances.data.usdc)}` : '…'}
          </T>
          {funds.status === 'needSol' ? (
            <>
              <Banner tone="warning" text={t('airdropFailed')} />
              <Row>
                <Button kind="secondary" title="Copy address" onPress={() => Clipboard.setString(account.address)} style={{ flex: 1 }} />
                <Button kind="secondary" title="faucet.solana.com" onPress={() => Linking.openURL('https://faucet.solana.com')} style={{ flex: 1 }} />
              </Row>
            </>
          ) : null}
          {funds.status === 'done' ? <Banner text={t('testFundsDone')} /> : null}
          <Button
            testID="get-test-funds"
            title={funds.status === 'done' ? t('continue') : t('getTestFunds')}
            loading={funds.status === 'airdrop' || funds.status === 'mint'}
            onPress={funds.status === 'done' ? finish : funds.get}
          />
          {funds.status !== 'done' ? <Button kind="ghost" title={t('skip')} onPress={finish} /> : null}
        </Card>
      )}
    </Screen>
  )
}
