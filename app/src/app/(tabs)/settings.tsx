import Clipboard from '@react-native-clipboard/clipboard'
import { useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import * as Linking from 'expo-linking'
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { Avatar, Banner, Button, Card, Choice, Divider, Field, Header, ListRow, Pill, Row, Screen, Section, T, short } from '@/components/ui'
import { useTestFunds } from '@/components/use-test-funds'
import { useWallet } from '@/components/wallet'
import { CONFIG, hasBackend } from '@/lib/config'
import { useBalances } from '@/lib/hooks'
import { LANGUAGES, type Lang } from '@/lib/i18n'
import { CURRENCIES, fmtUsdc } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { ensureNotificationPermission } from '@/lib/reminders'
import { callFunction } from '@/lib/supabase'
import { space } from '@/lib/theme'

export default function Settings() {
  const { prefs, update, t } = usePrefs()
  const { account, disconnect, signIn } = useWallet()
  const balances = useBalances(account?.address)
  const funds = useTestFunds()
  const qc = useQueryClient()
  const [verifying, setVerifying] = useState(false)
  const [remindersOn, setRemindersOn] = useState<boolean | null>(null)

  const verifySeeker = async () => {
    if (!account) return
    setVerifying(true)
    try {
      const payload = await callFunction<Record<string, unknown>>('verify-seeker', { action: 'nonce' })
      const out = await signIn(payload)
      const r = await callFunction<{ verified_seeker: boolean }>('verify-seeker', {
        action: 'verify',
        address: account.address,
        nonce: payload.nonce,
        signature: Array.from(out.signature),
        signedMessage: Array.from(out.signedMessage),
        prefs: { language: prefs.lang, currency: prefs.currency, timezone: prefs.timezone },
      })
      qc.invalidateQueries({ queryKey: ['seeker-badge'] })
      Alert.alert(r.verified_seeker ? t('verifiedSeeker') : 'No Seeker Genesis Token found', r.verified_seeker ? '✓' : 'The badge is optional; everything in Turn works without it.')
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : String(e))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <Screen back={false}>
      <Header title={t('settings')} />

      {account ? (
        <Section title={t('account')}>
          <Card style={{ paddingVertical: 4 }}>
            <ListRow
              leading={<Avatar label={account.address} size={42} />}
              title={short(account.address, 6)}
              subtitle={`${account.via === 'seeker' ? 'Seeker Connect' : 'Mobile Wallet Adapter'}${balances.data ? ` · ${fmtUsdc(balances.data.usdc)} · ${(Number(balances.data.sol) / 1e9).toFixed(3)} SOL` : ''}`}
              right={<Pill text="Devnet" tone="sun" />}
            />
            <Divider inset={52} />
            <ListRow icon="copy" title={t('copyAddress')} onPress={() => { Clipboard.setString(account.address); Alert.alert(t('copied'), account.address) }} />
            <Divider inset={52} />
            <ListRow icon="external-link" title={t('viewOnExplorer')} chevron onPress={() => Linking.openURL(CONFIG.explorer(`address/${account.address}`))} />
            {hasBackend() ? (
              <>
                <Divider inset={52} />
                <ListRow icon="award" title={verifying ? '…' : `Verify Seeker`} subtitle={`${t('verifiedSeeker')} badge (Sign In With Solana)`} chevron onPress={verifySeeker} />
              </>
            ) : null}
          </Card>
        </Section>
      ) : null}

      <Section title={t('preferences')}>
        <Card style={{ gap: space.lg }}>
          <View style={{ gap: space.sm }}>
            <T v="label" muted>{t('chooseLanguage')}</T>
            <Choice options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} value={prefs.lang} onChange={(v) => update({ lang: v as Lang })} />
          </View>
          <View style={{ gap: space.sm }}>
            <T v="label" muted>{t('chooseCurrency')}</T>
            <Choice scroll options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={prefs.currency} onChange={(v) => update({ currency: v })} />
          </View>
          <Field label={t('chooseTimezone')} value={prefs.timezone} onChangeText={(v) => update({ timezone: v })} autoCapitalize="none" />
          <Divider />
          <ListRow
            icon="bell"
            title={t('reminders')}
            subtitle={remindersOn === false ? 'Blocked in Android settings' : t('remindersBody')}
            right={remindersOn ? <Pill text="On" tone="success" /> : <Button size="sm" kind="secondary" title="Allow" onPress={async () => setRemindersOn(await ensureNotificationPermission())} />}
          />
        </Card>
      </Section>

      {account ? (
        <Section title="Devnet">
          <Card style={{ paddingVertical: 4 }}>
            <ListRow icon="download" title={t('getTestFunds')} subtitle={t('getTestFundsBody')} onPress={funds.get} right={funds.status === 'airdrop' || funds.status === 'mint' ? <T v="small" muted>…</T> : undefined} />
          </Card>
          {funds.status === 'needSol' ? <Banner tone="warning" text={t('airdropFailed')} /> : null}
          {funds.status === 'done' ? <Banner tone="green" icon="check-circle" text={t('testFundsDone')} /> : null}
        </Section>
      ) : null}

      <Section title={t('about')}>
        <Card style={{ paddingVertical: 4 }}>
          <ListRow icon="globe" title={t('network')} value="Solana devnet" />
          <Divider inset={52} />
          <ListRow icon="cpu" title={t('program')} subtitle={short(CONFIG.programId, 8)} chevron onPress={() => Linking.openURL(CONFIG.explorer(`address/${CONFIG.programId}`))} />
          <Divider inset={52} />
          <ListRow icon="server" title="Backend" value={hasBackend() ? 'Connected' : 'Off'} />
          <Divider inset={52} />
          <ListRow icon="layout" title="Website" chevron onPress={() => Linking.openURL(CONFIG.siteUrl)} />
          <Divider inset={52} />
          <ListRow icon="github" title="Source code" chevron onPress={() => Linking.openURL(CONFIG.identityUri)} />
        </Card>
        <T v="small" faint style={{ textAlign: 'center' }}>Turn {Constants.expoConfig?.version ?? ''} · test USDC only · no real money</T>
      </Section>

      {account ? (
        <Row>
          <Button
            kind="danger"
            icon="log-out"
            title={t('disconnect')}
            style={{ flex: 1 }}
            onPress={async () => {
              await disconnect()
              update({ onboarded: false })
              router.replace('/onboarding')
            }}
          />
        </Row>
      ) : null}
    </Screen>
  )
}
