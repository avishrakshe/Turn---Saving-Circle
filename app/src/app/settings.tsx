import Clipboard from '@react-native-clipboard/clipboard'
import * as Linking from 'expo-linking'
import { router } from 'expo-router'
import { Button, Card, Choice, Field, Header, KV, T, Screen, short } from '@/components/ui'
import { useTestFunds } from '@/components/use-test-funds'
import { useWallet } from '@/components/wallet'
import { CONFIG, hasBackend } from '@/lib/config'
import { LANGUAGES, type Lang } from '@/lib/i18n'
import { CURRENCIES } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { ensureNotificationPermission } from '@/lib/reminders'

export default function Settings() {
  const { prefs, update, t } = usePrefs()
  const { account, disconnect } = useWallet()
  const funds = useTestFunds()
  return (
    <Screen>
      <Header title={t('settings')} />
      <Card>
        <T v="heading">{t('chooseLanguage')}</T>
        <Choice options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} value={prefs.lang} onChange={(v) => update({ lang: v as Lang })} />
        <T v="heading">{t('chooseCurrency')}</T>
        <Choice options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={prefs.currency} onChange={(v) => update({ currency: v })} />
        <Field label={t('chooseTimezone')} value={prefs.timezone} onChangeText={(v) => update({ timezone: v })} autoCapitalize="none" />
        <Button kind="secondary" title="Allow payment reminders" onPress={ensureNotificationPermission} />
      </Card>
      {account ? (
        <Card>
          <KV k="Wallet" v={short(account.address, 6)} />
          <KV k="Connected via" v={account.via === 'seeker' ? 'Seeker Connect' : 'Mobile Wallet Adapter'} />
          <Button kind="secondary" title="Copy address" onPress={() => Clipboard.setString(account.address)} />
          <Button kind="secondary" title={t('getTestFunds')} loading={funds.status === 'airdrop' || funds.status === 'mint'} onPress={funds.get} />
          {funds.status === 'needSol' ? <T v="small">{t('airdropFailed')}</T> : null}
          <Button
            kind="danger"
            title={t('disconnect')}
            onPress={async () => {
              await disconnect()
              update({ onboarded: false })
              router.replace('/onboarding')
            }}
          />
        </Card>
      ) : null}
      <Card>
        <KV k="Network" v="Solana devnet" />
        <KV k="Program" v={short(CONFIG.programId, 6)} />
        <KV k="Backend" v={hasBackend() ? 'Supabase connected' : 'Not configured'} />
        <Button kind="ghost" title={t('viewOnExplorer')} onPress={() => Linking.openURL(CONFIG.explorer(`address/${CONFIG.programId}`))} />
        <Button kind="ghost" title="Source code" onPress={() => Linking.openURL(CONFIG.identityUri)} />
      </Card>
    </Screen>
  )
}
