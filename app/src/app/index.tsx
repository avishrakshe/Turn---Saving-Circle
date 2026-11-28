import { Redirect, router } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Card, Pill, Row, T, short } from '@/components/ui'
import { useWallet } from '@/components/wallet'
import { fmtWhen, useBalances, useMyCircles, useNow, useOpenCircles, useReputation } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { scheduleReminders } from '@/lib/reminders'
import { useSeekerBadge } from '@/lib/seeker'
import { CircleStatus, deadlineOf, hasPaid, owedNow, turnScore, type CircleView } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'

export default function Home() {
  const { prefs, ready, t } = usePrefs()
  const { account } = useWallet()
  const p = usePalette()
  const now = useNow()
  const rates = useRates()
  const balances = useBalances(account?.address)
  const mine = useMyCircles(account?.address)
  const open = useOpenCircles()
  const rep = useReputation(account?.address)
  const badge = useSeekerBadge(account?.address)

  useEffect(() => {
    if (account && mine.data) scheduleReminders(mine.data, account.address, prefs.lang, prefs.currency, rates.data)
  }, [account, mine.data, prefs.lang, prefs.currency, rates.data])

  if (!ready) return <ActivityIndicator style={{ flex: 1 }} />
  if (!account || !prefs.onboarded) return <Redirect href="/onboarding" />

  const money = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const myAddrs = new Set(mine.data?.map((v) => v.address))
  const joinable = (open.data ?? []).filter((o) => !myAddrs.has(o.address)).slice(0, 8)

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.paper }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={mine.isFetching} onRefresh={() => { mine.refetch(); open.refetch(); balances.refetch() }} />}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row>
            <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.marigold }} />
            <T v="display">Turn</T>
            <Pill text="Devnet" tone="marigold" />
          </Row>
          <Pressable onPress={() => router.push('/settings')} accessibilityLabel={t('settings')}>
            <T v="heading" color={p.teal}>{t('settings')}</T>
          </Pressable>
        </Row>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <T v="label" muted>{t('balance')}</T>
              <T v="title">{balances.data ? money(balances.data.usdc) : '…'}</T>
              <T v="small" muted>
                {balances.data ? `${fmtUsdc(balances.data.usdc)} · ${(Number(balances.data.sol) / 1e9).toFixed(3)} SOL` : ''}
                {rates.data && !rates.data.live && prefs.currency !== 'USD' ? ` · ${t('approxRate')}` : ''}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 6 }}>
              <T v="label" muted>{t('turnScore')}</T>
              <T v="title" color={p.teal}>{turnScore(rep.data ?? null)}</T>
              {badge.data ? <Pill text={`✓ ${t('verifiedSeeker')}`} tone="teal" /> : null}
            </View>
          </Row>
          <T v="small" muted>{short(account.address, 6)} · {account.via === 'seeker' ? 'Seeker Connect' : 'Mobile Wallet Adapter'}</T>
          {balances.data && balances.data.usdc === 0n ? <Button kind="secondary" title={t('getTestFunds')} onPress={() => router.push('/onboarding')} /> : null}
        </Card>

        <Row>
          <Button title={t('createCircle')} onPress={() => router.push('/create')} style={{ flex: 1 }} testID="create-circle" />
          <Button title={t('scanInvite')} kind="secondary" onPress={() => router.push('/join')} style={{ flex: 1 }} />
        </Row>

        <T v="title">{t('myCircles')}</T>
        {mine.isLoading ? <ActivityIndicator /> : null}
        {mine.data?.length === 0 ? <T muted>{t('noCircles')}</T> : null}
        {mine.data?.map((v) => <MyCircleCard key={v.address} v={v} wallet={account.address} now={now} money={money} />)}

        {joinable.length ? <T v="title">{t('openCircles')}</T> : null}
        {joinable.map((o) => (
          <Pressable key={o.address} onPress={() => router.push({ pathname: '/join', params: { circle: o.address } })}>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="heading">{o.circle.localName || 'Circle'}</T>
                <Pill text={t('forming', { count: o.circle.memberCount, n: o.circle.maxMembers })} />
              </Row>
              <T muted>
                {money(o.circle.contribution)} · {o.circle.maxMembers} {t('members').toLowerCase()} · {Number(o.circle.roundSecs) < 3600 ? t('demo2min') : `${Number(o.circle.roundSecs) / 86400}d`}
              </T>
            </Card>
          </Pressable>
        ))}

        <Row>
          <Button title={t('agent')} kind="teal" onPress={() => router.push('/agent')} style={{ flex: 1 }} />
        </Row>
      </ScrollView>
    </SafeAreaView>
  )
}

function MyCircleCard({ v, wallet, now, money }: { v: CircleView; wallet: string; now: bigint; money: (u: bigint) => string }) {
  const { prefs, t } = usePrefs()
  const p = usePalette()
  const c = v.circle
  const me = v.members.find((m) => m.wallet === wallet)
  const pos = c.roster.findIndex((r) => r.wallet === wallet)
  const status =
    c.status === CircleStatus.Forming
      ? t('forming', { count: c.memberCount, n: c.maxMembers })
      : c.status === CircleStatus.Active
        ? t('round', { r: c.currentRound + 1, n: c.memberCount })
        : c.status === CircleStatus.Completed
          ? 'Completed'
          : 'Closed'
  const owed = me ? owedNow(c, me, now) : 0n
  return (
    <Pressable onPress={() => router.push({ pathname: '/circle/[id]', params: { id: v.address } })}>
      <Card tone={c.status === CircleStatus.Active && pos === c.currentRound ? 'marigold' : undefined}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="heading">{c.localName || 'Circle'}</T>
          <Pill text={status} tone={c.status === CircleStatus.Active ? 'teal' : 'neutral'} />
        </Row>
        {c.status === CircleStatus.Active && me ? (
          hasPaid(me, c.currentRound) ? (
            <T muted>{t('alreadyPaid')} · {t('yourPosition')} #{pos + 1}</T>
          ) : (
            <T>
              {t('nextDue')}: <T v="heading" color={p.marigoldInk}>{money(owed)}</T> {t('dueIn', { when: fmtWhen(deadlineOf(c), now, prefs.timezone) })}
            </T>
          )
        ) : null}
        <T v="small" muted>{money(c.contribution)} × {c.maxMembers} · {t('yourPosition')} #{pos + 1}</T>
      </Card>
    </Pressable>
  )
}
