import Clipboard from '@react-native-clipboard/clipboard'
import * as Linking from 'expo-linking'
import { Redirect, router } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native'
import { Avatar, Banner, Button, Card, Divider, IconAction, ListRow, Logo, MemberDots, Pill, Row, Screen, Section, T, short } from '@/components/ui'
import { useTestFunds } from '@/components/use-test-funds'
import { useWallet } from '@/components/wallet'
import { fmtWhen, periodLabel, useBalances, useMyCircles, useNow, useOpenCircles, useReputation } from '@/lib/hooks'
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
  const funds = useTestFunds()

  useEffect(() => {
    if (account && mine.data) scheduleReminders(mine.data, account.address, prefs.lang, prefs.currency, rates.data)
  }, [account, mine.data, prefs.lang, prefs.currency, rates.data])

  if (!ready) return <ActivityIndicator style={{ flex: 1 }} />
  if (!account || !prefs.onboarded) return <Redirect href="/onboarding" />

  const money = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const myAddrs = new Set(mine.data?.map((v) => v.address))
  const joinable = (open.data ?? []).filter((o) => !myAddrs.has(o.address)).slice(0, 8)
  const usdc = balances.data?.usdc
  const sol = balances.data ? Number(balances.data.sol) / 1e9 : null
  const due = (mine.data ?? [])
    .map((v) => ({ v, me: v.members.find((m) => m.wallet === account.address) }))
    .filter(({ v, me }) => v.circle.status === CircleStatus.Active && me && owedNow(v.circle, me, now) > 0n)
  const fundsBusy = funds.status === 'airdrop' || funds.status === 'mint'

  return (
    <Screen back={false} refreshing={mine.isFetching} onRefresh={() => { mine.refetch(); open.refetch(); balances.refetch() }}>
      {/* account header */}
      <Row style={{ justifyContent: 'space-between', paddingTop: space.sm }}>
        <Row gap={10}>
          <Logo size={30} />
          <T v="title" style={{ fontSize: 30 }}>Turn</T>
          <Pill text="Devnet" tone="sun" />
        </Row>
        <Pressable onPress={() => router.push('/settings')} accessibilityLabel={t('settings')} hitSlop={8}>
          <Row gap={8} style={{ backgroundColor: p.paperRaised, borderRadius: 999, paddingLeft: 4, paddingRight: 12, paddingVertical: 4, borderWidth: 0.5, borderColor: p.lineStrong }}>
            <Avatar label={account.address} size={28} />
            <T v="label">{short(account.address, 4)}</T>
          </Row>
        </Pressable>
      </Row>

      {/* balance */}
      <View style={{ gap: 6, paddingVertical: space.sm }}>
        <T v="label" muted>{t('totalBalance')}</T>
        <T v="hero" testID="balance">{usdc !== undefined ? money(usdc) : '—'}</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <T muted>{usdc !== undefined ? fmtUsdc(usdc) : ''}{sol !== null ? ` · ${sol.toFixed(3)} SOL` : ''}</T>
          {/* 500 is the neutral starting score; show it only once there is on-chain history behind it */}
          {rep.data && rep.data.onTime + rep.data.late + rep.data.defaults + rep.data.circlesCompleted > 0 ? (
            <Pill text={`${t('turnScore')} ${turnScore(rep.data)}`} tone={rep.data.defaults > 0 ? 'danger' : 'green'} icon="award" />
          ) : (
            <Pill text={t('noHistory')} tone="neutral" icon="user" />
          )}
          {badge.data ? <Pill text={t('verifiedSeeker')} tone="green" icon="check-circle" /> : null}
        </Row>
      </View>

      {/* quick actions */}
      <Row style={{ justifyContent: 'space-between' }}>
        <IconAction icon="plus" label={t('create_short')} tone="sun" onPress={() => router.push('/create')} testID="create-circle" />
        <IconAction icon="maximize" label={t('join_short')} onPress={() => router.push('/join')} />
        <IconAction icon="download" label={t('addFunds')} onPress={funds.get} testID="add-funds" />
        <IconAction icon="zap" label={t('agentTab')} onPress={() => router.push('/agent')} />
      </Row>

      {/* funds */}
      {fundsBusy ? <Banner tone="green" icon="loader" text={funds.status === 'airdrop' ? 'Getting devnet SOL for fees…' : 'Minting 500 test USDC. Approve in your wallet.'} /> : null}
      {funds.status === 'done' ? <Banner tone="green" icon="check-circle" text={t('testFundsDone')} /> : null}
      {funds.status === 'needSol' ? (
        <Banner tone="warning" text={t('airdropFailed')} action="faucet.solana.com" onAction={() => { Clipboard.setString(account.address); Linking.openURL('https://faucet.solana.com') }} />
      ) : null}
      {usdc === 0n && !fundsBusy && funds.status !== 'done' ? (
        <Card tone="sunk">
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <Logo size={40} />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="heading">{t('emptyFundsTitle')}</T>
              <T v="small" muted>{t('emptyFundsBody')}</T>
            </View>
          </Row>
          <Button kind="accent" icon="download" title={t('getTestFunds')} onPress={funds.get} testID="get-test-funds" />
        </Card>
      ) : null}

      {/* due now */}
      {due.map(({ v, me }) => {
        const c = v.circle
        const owed = owedNow(c, me!, now)
        const mineTurn = c.roster[c.currentRound]?.wallet === account.address
        return (
          <Card key={v.address} tone="sun" onPress={() => router.push({ pathname: '/circle/[id]', params: { id: v.address } })}>
            <Row gap={space.md}>
              <MemberDots seats={c.maxMembers} filled={c.memberCount} paid={v.members.map((m) => hasPaid(m, c.currentRound))} current={c.currentRound} size={48} />
              <View style={{ flex: 1 }}>
                <T v="label" color={p.sunInk}>{t('dueNow')}</T>
                <T v="title" style={{ fontSize: 26 }}>{money(owed)}</T>
                <T v="small" muted>{c.localName} · {t('dueIn', { when: fmtWhen(deadlineOf(c), now, prefs.timezone) })}</T>
              </View>
              <Button size="sm" title={t('contribute', { amount: '' }).trim()} onPress={() => router.push({ pathname: '/circle/[id]', params: { id: v.address } })} />
            </Row>
            {mineTurn ? <T v="small" color={p.sunInk}>{t('yourTurnNow')}</T> : null}
          </Card>
        )
      })}

      {/* my circles */}
      <Section title={t('myCircles')}>
        {mine.isLoading ? <ActivityIndicator color={p.green} /> : null}
        {mine.data?.length === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
            <Logo size={56} />
            <T v="heading" style={{ marginTop: space.sm }}>{t('noCirclesTitle')}</T>
            <T v="small" muted style={{ textAlign: 'center' }}>{t('noCirclesBody')}</T>
          </Card>
        ) : null}
        {mine.data?.length ? (
          <Card style={{ paddingVertical: 4 }}>
            {mine.data.map((v, i) => (
              <View key={v.address}>
                {i > 0 ? <Divider inset={56} /> : null}
                <MyCircleRow v={v} wallet={account.address} now={now} money={money} />
              </View>
            ))}
          </Card>
        ) : null}
      </Section>

      {/* open circles */}
      {joinable.length ? (
        <Section title={t('openCircles')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingRight: space.lg }}>
            {joinable.map((o) => (
              <Card key={o.address} style={{ width: 236 }} onPress={() => router.push({ pathname: '/join', params: { circle: o.address } })}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <MemberDots seats={o.circle.maxMembers} filled={o.circle.memberCount} size={46} />
                  <Pill text={`${o.circle.memberCount}/${o.circle.maxMembers}`} tone="green" icon="users" />
                </Row>
                <T v="heading" numberOfLines={1}>{o.circle.localName || 'Circle'}</T>
                <T v="small" muted>{money(o.circle.contribution)} / {periodLabel(o.circle.roundSecs)} · {t('members_count', { n: o.circle.maxMembers })}</T>
                <T v="label" color={p.green}>{t('join')} →</T>
              </Card>
            ))}
          </ScrollView>
        </Section>
      ) : null}
    </Screen>
  )
}

function MyCircleRow({ v, wallet, now, money }: { v: CircleView; wallet: string; now: bigint; money: (u: bigint) => string }) {
  const { prefs, t } = usePrefs()
  const c = v.circle
  const me = v.members.find((m) => m.wallet === wallet)
  const pos = c.roster.findIndex((r) => r.wallet === wallet)
  const active = c.status === CircleStatus.Active
  const owed = me ? owedNow(c, me, now) : 0n
  const status =
    c.status === CircleStatus.Forming
      ? `${c.memberCount}/${c.maxMembers}`
      : active
        ? t('round', { r: c.currentRound + 1, n: c.memberCount })
        : c.status === CircleStatus.Completed
          ? 'Completed'
          : 'Closed'
  const potAt = c.roundStart + c.roundSecs * BigInt(pos - c.currentRound + 1)
  const yourPot = me?.received
    ? 'Pot received'
    : active
      ? pos === c.currentRound
        ? 'Your pot: this round'
        : `Your pot: round ${pos + 1} · ≈ ${fmtWhen(potAt, now, prefs.timezone)}`
      : `Your pot: round ${pos + 1}`
  const subtitle = active
    ? owed > 0n
      ? `${money(owed)} ${t('dueIn', { when: fmtWhen(deadlineOf(c), now, prefs.timezone) })}\n${yourPot}`
      : `${t('alreadyPaid')} · ${yourPot}`
    : `${money(c.contribution)} / ${periodLabel(c.roundSecs)} · ${yourPot}`
  return (
    <ListRow
      leading={<MemberDots seats={c.maxMembers} filled={c.memberCount} paid={active ? v.members.map((m) => hasPaid(m, c.currentRound)) : []} current={active ? c.currentRound : -1} size={44} />}
      title={c.localName || 'Circle'}
      subtitle={subtitle}
      right={<Pill text={status} tone={active ? (owed > 0n ? 'sun' : 'green') : 'neutral'} />}
      chevron
      onPress={() => router.push({ pathname: '/circle/[id]', params: { id: v.address } })}
    />
  )
}
