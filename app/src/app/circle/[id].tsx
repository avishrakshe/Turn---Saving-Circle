import type { Address } from '@solana/kit'
import { router, useLocalSearchParams } from 'expo-router'
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CircleRing, type RingMember } from '@/components/circle-ring'
import { FamilyPayCard, InviteCard } from '@/components/invite'
import { PayoutPanel } from '@/components/payout-panel'
import { Avatar, Banner, Button, Card, KV, Pill, Row, T, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { fmtWhen, periodLabel, useCircle, useNow } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { CircleStatus, contributeIxs, deadlineOf, hasPaid, owedNow, planCrank, type CrankStep } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'
import { useQuery } from '@tanstack/react-query'

export default function CircleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const address = id as Address
  const { prefs, t } = usePrefs()
  const { account } = useWallet()
  const p = usePalette()
  const now = useNow()
  const rates = useRates()
  const view = useCircle(address)
  const { run, busy } = useTx()

  const crank = useQuery({
    enabled: !!view.data && !!account,
    queryKey: ['crank', address, view.dataUpdatedAt, now / 5n],
    queryFn: () => planCrank(view.data!, account!.address, now),
  })

  if (!view.data) return <SafeAreaView style={{ flex: 1, backgroundColor: p.paper }}>{view.isLoading ? <ActivityIndicator style={{ marginTop: 40 }} /> : <T>Not found</T>}</SafeAreaView>

  const v = view.data
  const c = v.circle
  const me = account ? v.members.find((m) => m.wallet === account.address) : undefined
  const myPos = account ? c.roster.findIndex((r) => r.wallet === account.address) : -1
  const local = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const money = (u: bigint) => `${local(u)} · ${fmtUsdc(u)}`
  const active = c.status === CircleStatus.Active
  const deadline = deadlineOf(c)
  const owed = me ? owedNow(c, me, now) : 0n

  const ring: RingMember[] = Array.from({ length: c.maxMembers }, (_, i) => {
    const m = v.members[i]
    if (!m) return { label: '+', state: 'empty' as const }
    const state: RingMember['state'] = m.defaulted ? 'defaulted' : active && hasPaid(m, c.currentRound) ? 'paid' : 'unpaid'
    return { label: m.wallet, state, current: active && i === c.currentRound, me: m.wallet === account?.address }
  })

  const statusText =
    c.status === CircleStatus.Forming
      ? t('forming', { count: c.memberCount, n: c.maxMembers })
      : active
        ? t('round', { r: c.currentRound + 1, n: c.memberCount })
        : c.status === CircleStatus.Completed
          ? 'Completed'
          : 'Closed'

  const contribute = () =>
    account &&
    run(
      { title: t('contribute', { amount: local(owed) }), amount: money(owed), circle: c.localName, recipient: t('vaultRecipient') },
      () => contributeIxs(account.address, address, owed),
    )

  const steps = crank.data ?? []
  const runCrank = () =>
    account &&
    run(
      {
        title: t('runCircle'),
        circle: c.localName,
        lines: steps.map((s) => describeStep(s)),
        recipient: 'Permissionless steps: funds only move between members, the vault and the reserve, as the program rules allow.',
      },
      async () => steps.map((s) => s.ix),
    )

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.paper }} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={view.isFetching} onRefresh={() => void view.refetch()} />}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T v="display">{c.localName || 'Circle'}</T>
            <T muted>{statusText} · {money(c.contribution)} / {periodLabel(c.roundSecs)}</T>
          </View>
          <Pill text={active ? (now < deadline ? 'On track' : 'Due') : statusText} tone={active ? (now < deadline ? 'success' : 'warning') : 'neutral'} />
        </Row>

        <CircleRing
          members={ring}
          centerLabel={t('pot')}
          centerValue={local(c.contribution * BigInt(c.maxMembers))}
          centerNote={active ? (now < deadline ? fmtWhen(deadline, now, prefs.timezone) : 'Payout due') : undefined}
        />

        {c.status === CircleStatus.Forming ? <InviteCard circle={address} name={c.localName} /> : null}

        {active && me ? (
          <Card tone={owed > 0n ? 'marigold' : undefined}>
            <KV k={t('yourPosition')} v={`#${myPos + 1} of ${c.memberCount}${myPos === c.currentRound ? ' · this round!' : ''}`} />
            <KV k={t('nextDue')} v={owed > 0n ? money(owed) : t('alreadyPaid')} strong />
            {owed > 0n ? <T v="small" muted>{t('dueIn', { when: fmtWhen(deadline, now, prefs.timezone) })}</T> : null}
            {me.debt > 0n ? <T v="small" color={p.warning}>Owed to the reserve: {fmtUsdc(me.debt)} (deducted from your payout)</T> : null}
            {owed > 0n ? <Button testID="contribute" title={t('contribute', { amount: local(owed) })} onPress={contribute} loading={busy} /> : null}
            <Button kind="ghost" title={`${t('autopay')} →`} onPress={() => router.push({ pathname: '/agent', params: { circle: address } })} />
          </Card>
        ) : null}

        {active && me && owed > 0n ? <FamilyPayCard circle={address} member={me.wallet} amount={local(owed)} name={c.localName} /> : null}

        {account && (active || c.status === CircleStatus.Completed || c.status === CircleStatus.Closed) ? (
          <Card tone="teal">
            <T v="heading">{t('runCircle')}</T>
            <T v="small">{t('runCircleBody')}</T>
            {steps.length ? (
              <>
                {steps.map((s, i) => (
                  <T key={i} v="small">• {describeStep(s)}</T>
                ))}
                <Button testID="run-circle" kind="teal" title={`${t('runCircle')} (${steps.length})`} onPress={runCrank} loading={busy} />
              </>
            ) : (
              <T v="small" muted>{active ? t('nothingDue', { when: fmtWhen(deadline, now, prefs.timezone) }) : '—'}</T>
            )}
          </Card>
        ) : null}

        {me ? <PayoutPanel view={v} wallet={account!.address} /> : null}

        <Card>
          <T v="heading">{t('members')}</T>
          {v.members.map((m, i) => {
            const st = m.defaulted
              ? [t('defaulted'), 'danger']
              : !active
                ? [m.received ? t('received') : '—', 'neutral']
                : hasPaid(m, c.currentRound)
                  ? [t('paid'), 'success']
                  : [t('unpaid'), 'warning']
            return (
              <Row key={m.wallet} style={{ justifyContent: 'space-between' }}>
                <Row>
                  <Avatar label={m.wallet} index={i} size={32} ring={active && i === c.currentRound ? p.marigold : undefined} />
                  <View>
                    <T>#{i + 1} {short(m.wallet)}{m.wallet === account?.address ? ' (you)' : ''}</T>
                    <T v="small" muted>{m.received ? `${t('received')} · ${t('heldBack', { amount: fmtUsdc(m.heldBack) })}` : `Collateral ${fmtUsdc(m.collateral)}`}{m.debt > 0n ? ` · debt ${fmtUsdc(m.debt)}` : ''}</T>
                  </View>
                </Row>
                <Pill text={st[0]} tone={st[1] as any} />
              </Row>
            )
          })}
        </Card>

        <Card>
          <KV k="Vault" v={money(v.vault)} />
          <KV k={t('reserve')} v={money(v.reserve)} />
          <KV k="Holdback / reserve cut" v={`${c.holdbackBps / 100}% / ${c.reserveBps / 100}%`} />
          <KV k="Grace" v={`${Number(c.graceSecs)} s · late fee ${c.lateFeeBps / 100}%`} />
          <T v="small" muted selectable>{address}</T>
        </Card>
      </ScrollView>
    </SafeAreaView>
  )
}

function describeStep(s: CrankStep) {
  const who = s.who ? short(s.who) : ''
  switch (s.kind) {
    case 'collect':
      return `Collect auto-pay from ${who}`
    case 'cover':
      return `Reserve covers ${who} (debt + late fee deducted from their payout)`
    case 'slash':
      return `${who} received and stopped paying: seize collateral + holdback, reserve covers the rest`
    case 'payout':
      return `Pay this round's pot to ${who}`
    case 'close':
      return 'Close the circle and split the unused reserve'
    case 'settle':
      return `Refund collateral + reserve share to ${who}`
  }
}
