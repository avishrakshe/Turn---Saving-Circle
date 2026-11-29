import Clipboard from '@react-native-clipboard/clipboard'
import type { Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { router, useLocalSearchParams } from 'expo-router'
import { ActivityIndicator, View } from 'react-native'
import { CircleRing, type RingMember } from '@/components/circle-ring'
import { FamilyPayCard, InviteCard } from '@/components/invite'
import { PayoutPanel } from '@/components/payout-panel'
import { Avatar, Banner, Button, Card, Divider, KV, ListRow, Pill, Row, Screen, Section, T, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { CONFIG } from '@/lib/config'
import { fmtWhen, periodLabel, useCircle, useNow } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { CircleStatus, contributeIxs, deadlineOf, hasPaid, owedNow, planCrank, type CrankStep } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'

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
    // Query keys are JSON-hashed: a BigInt here crashed the screen ("Do not know how to serialize a BigInt").
    queryKey: ['crank', address, view.dataUpdatedAt, Number(now / 5n)],
    queryFn: () => planCrank(view.data!, account!.address, now),
    // Keep the previous plan on screen while the next one is computed: without this the list (and the
    // "Run the circle" button) blinked off and on every few seconds.
    placeholderData: (prev) => prev,
  })

  if (!view.data) {
    return (
      <Screen>
        {view.isLoading ? <ActivityIndicator color={p.green} style={{ marginTop: 80 }} /> : <Banner tone="warning" text="Circle not found on devnet." />}
      </Screen>
    )
  }

  const v = view.data
  const c = v.circle
  const me = account ? v.members.find((m) => m.wallet === account.address) : undefined
  const myPos = account ? c.roster.findIndex((r) => r.wallet === account.address) : -1
  const local = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const money = (u: bigint) => `${local(u)} · ${fmtUsdc(u)}`
  const active = c.status === CircleStatus.Active
  const forming = c.status === CircleStatus.Forming
  const deadline = deadlineOf(c)
  const owed = me ? owedNow(c, me, now) : 0n
  const late = active && now > deadline
  const steps = crank.data ?? []

  const ring: RingMember[] = Array.from({ length: c.maxMembers }, (_, i) => {
    const m = v.members[i]
    if (!m) return { label: '+', state: 'empty' as const }
    const state: RingMember['state'] = m.defaulted ? 'defaulted' : active && hasPaid(m, c.currentRound) ? 'paid' : 'unpaid'
    return { label: m.wallet, state, current: active && i === c.currentRound, me: m.wallet === account?.address }
  })

  const statusText = forming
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

  const canJoin = forming && !me && c.memberCount < c.maxMembers
  const footer =
    canJoin || (active && me && owed > 0n) || steps.length ? (
      <>
        {canJoin ? <Button icon="user-plus" title={`${t('join')} · ${fmtUsdc(c.contribution)}`} onPress={() => router.push({ pathname: '/join', params: { circle: address } })} /> : null}
        {active && me && owed > 0n ? <Button testID="contribute" icon="arrow-up-right" kind={late ? 'sun' : 'primary'} title={t('contribute', { amount: local(owed) })} onPress={contribute} loading={busy} /> : null}
        {steps.length ? <Button testID="run-circle" kind="accent" icon="play" title={`${t('runCircle')} · ${steps.length}`} onPress={runCrank} loading={busy} /> : null}
      </>
    ) : undefined

  return (
    <Screen footer={footer} refreshing={view.isFetching} onRefresh={() => void view.refetch()} right={<Pill text={active ? (late ? 'Payout due' : 'On track') : statusText} tone={active ? (late ? 'sun' : 'success') : 'neutral'} />}>
      <View style={{ gap: 4 }}>
        <T v="label" muted>{statusText}</T>
        <T v="display">{c.localName || 'Circle'}</T>
        <T muted>{money(c.contribution)} / {periodLabel(c.roundSecs)}</T>
      </View>

      <CircleRing
        members={ring}
        centerLabel={t('pot')}
        centerValue={local(c.contribution * BigInt(c.maxMembers))}
        centerNote={active ? (now < deadline ? fmtWhen(deadline, now, prefs.timezone) : 'Payout due') : forming ? `${c.maxMembers - c.memberCount} seats left` : undefined}
      />

      {/* stats strip */}
      <Card style={{ flexDirection: 'row', paddingVertical: 14 }}>
        <Stat label={t('perRound')} value={local(c.contribution)} />
        <View style={{ width: 0.5, backgroundColor: p.lineStrong }} />
        <Stat label={t('roundOf')} value={active ? `${c.currentRound + 1}/${c.memberCount}` : `—/${c.maxMembers}`} />
        <View style={{ width: 0.5, backgroundColor: p.lineStrong }} />
        <Stat label={t('vault')} value={local(v.vault)} />
      </Card>

      {/* When do I get the pot? */}
      {me && myPos >= 0 ? <YourPot v={v} myPos={myPos} now={now} local={local} /> : null}

      <Section title="Payout schedule">
        <Card style={{ paddingVertical: 4 }}>
          {Array.from({ length: c.maxMembers }, (_, r) => {
            const w = c.roster[r]?.wallet
            const mine = !!w && w === account?.address
            const payAt = c.roundStart + c.roundSecs * BigInt(r - c.currentRound + 1)
            const status = forming
              ? ['Starts when the circle fills', 'neutral']
              : c.status !== CircleStatus.Active || r < c.currentRound
                ? ['Received', 'success']
                : r === c.currentRound
                  ? [now < deadline ? `Pays out ${fmtWhen(deadline, now, prefs.timezone)}` : 'Payout due now', 'sun']
                  : [`≈ ${fmtWhen(payAt, now, prefs.timezone)}`, 'neutral']
            return (
              <View key={r}>
                {r > 0 ? <Divider inset={52} /> : null}
                <ListRow
                  leading={
                    <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? p.sun : p.paperSunk }}>
                      <T v="number" color={mine ? p.onSun : p.inkMuted}>{r + 1}</T>
                    </View>
                  }
                  title={`Round ${r + 1} · ${w ? (mine ? 'You' : short(w)) : 'Empty seat'}`}
                  subtitle={status[0]}
                  right={mine ? <Pill text="Your pot" tone="sun" icon="gift" /> : r === c.currentRound && active ? <Pill text="Now" tone="sun" /> : undefined}
                />
              </View>
            )
          })}
        </Card>
      </Section>

      {forming ? <InviteCard circle={address} name={c.localName} /> : null}

      {active && me ? (
        <Card tone={owed > 0n ? 'sun' : 'green'}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="label" color={owed > 0n ? p.sunInk : p.green}>{owed > 0n ? t('nextDue') : t('alreadyPaid')}</T>
            <Pill text={`#${myPos + 1} of ${c.memberCount}`} tone={myPos === c.currentRound ? 'sun' : 'neutral'} icon="hash" />
          </Row>
          <T v="title">{owed > 0n ? local(owed) : '✓'}</T>
          {owed > 0n ? <T v="small" muted>{fmtUsdc(owed)} · {t('dueIn', { when: fmtWhen(deadline, now, prefs.timezone) })}</T> : null}
          {myPos === c.currentRound ? <T v="small" color={p.sunInk}>{t('yourTurnNow')}</T> : null}
          {me.debt > 0n ? <T v="small" color={p.warning}>Owed to the reserve: {fmtUsdc(me.debt)} (deducted from your payout)</T> : null}
          <Button kind="ghost" size="sm" icon="repeat" title={t('autopay')} onPress={() => router.push({ pathname: '/agent', params: { circle: address } })} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </Card>
      ) : null}

      {active && me && owed > 0n ? <FamilyPayCard circle={address} member={me.wallet} amount={local(owed)} name={c.localName} /> : null}

      {account && !forming ? (
        <Section title={t('runCircle')}>
          <Card>
            <T v="small" muted>{t('runCircleBody')}</T>
            {steps.length ? (
              steps.map((s, i) => <ListRow key={i} icon={stepIcon(s)} title={describeStep(s)} />)
            ) : (
              <T v="small">{active ? t('nothingDue', { when: fmtWhen(deadline, now, prefs.timezone) }) : '—'}</T>
            )}
          </Card>
        </Section>
      ) : null}

      {me ? <PayoutPanel view={v} wallet={account!.address} /> : null}

      <Section title={`${t('members')} · ${c.memberCount}/${c.maxMembers}`}>
        <Card style={{ paddingVertical: 4 }}>
          {v.members.map((m, i) => {
            const st: [string, 'danger' | 'neutral' | 'success' | 'sun'] = m.defaulted
              ? [t('defaulted'), 'danger']
              : !active
                ? [m.received ? t('received') : '—', 'neutral']
                : hasPaid(m, c.currentRound)
                  ? [t('paid'), 'success']
                  : [t('unpaid'), 'sun']
            return (
              <View key={m.wallet}>
                {i > 0 ? <Divider inset={52} /> : null}
                <ListRow
                  leading={<Avatar label={m.wallet} index={i} size={38} ring={active && i === c.currentRound ? p.sun : undefined} />}
                  title={`#${i + 1}  ${short(m.wallet)}${m.wallet === account?.address ? '  (you)' : ''}`}
                  subtitle={m.received ? `${t('received')} · ${t('heldBack', { amount: fmtUsdc(m.heldBack) })}` : `Collateral ${fmtUsdc(m.collateral)}${m.debt > 0n ? ` · debt ${fmtUsdc(m.debt)}` : ''}`}
                  right={<Pill text={st[0]} tone={st[1]} />}
                />
              </View>
            )
          })}
        </Card>
      </Section>

      <Section title={t('circleDetails')}>
        <Card>
          <KV k={t('vault')} v={money(v.vault)} />
          <KV k={t('reserve')} v={money(v.reserve)} />
          <KV k="Holdback / reserve cut" v={`${c.holdbackBps / 100}% / ${c.reserveBps / 100}%`} />
          <KV k="Grace · late fee" v={`${Number(c.graceSecs)} s · ${c.lateFeeBps / 100}%`} />
          <Divider />
          <ListRow icon="copy" title={short(address, 8)} subtitle={t('copyAddress')} onPress={() => Clipboard.setString(address)} />
          <ListRow icon="external-link" title={t('viewOnExplorer')} chevron onPress={() => Linking.openURL(CONFIG.explorer(`address/${address}`))} />
        </Card>
      </Section>
    </Screen>
  )
}

/** "When do I get the pot?": your round, when it pays out, and what arrives when. */
function YourPot({ v, myPos, now, local }: { v: NonNullable<ReturnType<typeof useCircle>['data']>; myPos: number; now: bigint; local: (u: bigint) => string }) {
  const { prefs } = usePrefs()
  const p = usePalette()
  const c = v.circle
  const me = v.members.find((m) => m.wallet === c.roster[myPos]?.wallet)
  const pot = c.contribution * BigInt(c.maxMembers)
  const hold = (pot * BigInt(c.holdbackBps)) / 10_000n
  const cut = (pot * BigInt(c.reserveBps)) / 10_000n
  const net = pot - hold - cut
  const forming = c.status === CircleStatus.Forming
  const payAt = c.roundStart + c.roundSecs * BigInt(myPos - c.currentRound + 1)
  const roundsAway = myPos - c.currentRound
  const headline = me?.received
    ? 'You have received your pot'
    : forming
      ? `Round ${myPos + 1} of ${c.maxMembers}`
      : roundsAway === 0
        ? now < payAt
          ? `This round · ${fmtWhen(payAt, now, prefs.timezone)}`
          : 'This round · payout due now'
        : `Round ${myPos + 1} · ≈ ${fmtWhen(payAt, now, prefs.timezone)}`
  return (
    <Card tone="sun">
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label" color={p.sunInk}>Your pot</T>
        <Pill text={me?.received ? 'Received' : roundsAway > 0 ? `${roundsAway} round${roundsAway > 1 ? 's' : ''} to go` : forming ? 'After the circle fills' : 'Your turn'} tone="sun" icon="gift" />
      </Row>
      <T v="title">{local(pot)}</T>
      <T v="small" color={p.sunInk}>{headline}</T>
      <Divider />
      <KV k="Paid to you when your round runs" v={local(net)} strong />
      <KV k="Held back, released after your last payment" v={local(hold)} />
      <KV k="Reserve share, returned at the end (if nobody defaults)" v={`≈ ${local(cut)}`} />
      <KV k="Your collateral, returned at the end" v={local(c.contribution)} />
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <T v="label" muted>{label}</T>
      <T v="number" numberOfLines={1}>{value}</T>
    </View>
  )
}

function stepIcon(s: CrankStep) {
  return ({ collect: 'repeat', cover: 'shield', slash: 'alert-triangle', payout: 'gift', close: 'lock', settle: 'corner-down-left' } as const)[s.kind]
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
