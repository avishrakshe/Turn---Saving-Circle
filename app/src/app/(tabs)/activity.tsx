import * as Linking from 'expo-linking'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Banner, Card, Divider, Header, ListRow, Row, Screen, Section, Segmented, T, type IconName } from '@/components/ui'
import { useWallet } from '@/components/wallet'
import { TurnInstruction } from '@/generated'
import { CONFIG } from '@/lib/config'
import { useHistory, type Activity } from '@/lib/history'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { space, usePalette } from '@/lib/theme'

type Filter = 'all' | 'paid' | 'received'

const ICON: Partial<Record<Activity['kind'], IconName>> = {
  [TurnInstruction.Contribute]: 'arrow-up-right',
  [TurnInstruction.Collect]: 'repeat',
  [TurnInstruction.Join]: 'user-plus',
  [TurnInstruction.CreateCircle]: 'plus-circle',
  [TurnInstruction.Payout]: 'gift',
  [TurnInstruction.ReleaseHoldback]: 'unlock',
  [TurnInstruction.SettleMember]: 'corner-down-left',
  [TurnInstruction.FaucetMint]: 'droplet',
  transfer: 'send',
  approve: 'check-square',
  revoke: 'x-square',
}

export default function ActivityScreen() {
  const { account } = useWallet()
  const { prefs } = usePrefs()
  const p = usePalette()
  const rates = useRates()
  const history = useHistory(account?.address)
  const [filter, setFilter] = useState<Filter>('all')
  const local = (u: bigint) => fmtLocal(u < 0n ? -u : u, prefs.currency, rates.data)

  const rows = (history.data ?? []).filter((r) => !r.failed && (r.delta !== 0n || r.kind === 'approve' || r.kind === 'revoke'))
  const isTest = (r: Activity) => r.kind === TurnInstruction.FaucetMint
  const paidIn = rows.filter((r) => r.delta < 0n && !isTest(r)).reduce((a, r) => a - r.delta, 0n)
  const received = rows.filter((r) => r.delta > 0n && !isTest(r)).reduce((a, r) => a + r.delta, 0n)
  const shown = rows.filter((r) => (filter === 'paid' ? r.delta < 0n : filter === 'received' ? r.delta > 0n : true))

  // group by day
  const groups = new Map<string, Activity[]>()
  for (const r of shown) {
    const d = r.time ? new Date(r.time * 1000).toLocaleDateString(undefined, { timeZone: prefs.timezone, weekday: 'short', day: 'numeric', month: 'short' }) : 'Pending'
    groups.set(d, [...(groups.get(d) ?? []), r])
  }

  return (
    <Screen back={false} refreshing={history.isFetching} onRefresh={() => void history.refetch()}>
      <Header title="Activity" subtitle="Every payment, payout and refund, read straight from Solana devnet." />

      <Card style={{ flexDirection: 'row', paddingVertical: 16 }}>
        <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          <T v="label" muted>Paid into circles</T>
          <T v="title" style={{ fontSize: 26 }}>{local(paidIn)}</T>
          <T v="small" faint>{fmtUsdc(paidIn)}</T>
        </View>
        <View style={{ width: 0.5, backgroundColor: p.lineStrong }} />
        <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          <T v="label" muted>Received from circles</T>
          <T v="title" style={{ fontSize: 26 }} color={p.success}>{local(received)}</T>
          <T v="small" faint>{fmtUsdc(received)}</T>
        </View>
      </Card>

      <Segmented<Filter> options={[{ value: 'all', label: 'All' }, { value: 'paid', label: 'Paid' }, { value: 'received', label: 'Received' }]} value={filter} onChange={setFilter} />

      {history.isLoading ? <ActivityIndicator color={p.green} style={{ marginTop: space.xl }} /> : null}
      {history.isError ? <Banner tone="warning" text="Could not load history from devnet. Pull to refresh." /> : null}
      {!history.isLoading && !shown.length ? (
        <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <T v="heading">No activity yet</T>
          <T v="small" muted style={{ textAlign: 'center' }}>Payments, payouts and refunds will appear here.</T>
        </Card>
      ) : null}

      {[...groups.entries()].map(([day, list]) => (
        <Section key={day} title={day}>
          <Card style={{ paddingVertical: 4 }}>
            {list.map((r, i) => (
              <View key={r.signature}>
                {i > 0 ? <Divider inset={52} /> : null}
                <ListRow
                  icon={ICON[r.kind] ?? 'circle'}
                  tone={r.delta > 0n ? 'green' : 'sun'}
                  title={r.label}
                  subtitle={`${r.circleName ?? (isTest(r) ? 'Devnet faucet' : 'Wallet')}${r.time ? ` · ${new Date(r.time * 1000).toLocaleTimeString(undefined, { timeZone: prefs.timezone, hour: '2-digit', minute: '2-digit' })}` : ''}`}
                  right={
                    r.delta === 0n ? (
                      <T v="small" muted>{r.kind === 'revoke' ? 'Off' : 'On'}</T>
                    ) : (
                    <View style={{ alignItems: 'flex-end' }}>
                      <T v="number" color={r.delta > 0n ? p.success : p.ink}>{`${r.delta > 0n ? '+' : '−'}${local(r.delta)}`}</T>
                      <T v="small" faint>{fmtUsdc(r.delta < 0n ? -r.delta : r.delta)}</T>
                    </View>
                    )
                  }
                  onPress={() => Linking.openURL(CONFIG.explorer(`tx/${r.signature}`))}
                />
              </View>
            ))}
          </Card>
        </Section>
      ))}
      {shown.length ? (
        <Row style={{ justifyContent: 'center' }}>
          <T v="small" faint>Tap any entry to open it on Solana Explorer</T>
        </Row>
      ) : null}
    </Screen>
  )
}
