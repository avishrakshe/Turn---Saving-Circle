import type { Address } from '@solana/kit'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { InviteCard } from '@/components/invite'
import { Button, Card, Choice, Divider, Field, Header, Icon, KV, MemberDots, Row, Screen, Section, Segmented, T } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { fmtLocal, fmtUsdc, fromUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { useSeekerBadge } from '@/lib/seeker'
import { createCircleIxs, protectionFor } from '@/lib/turn'
import { space, usePalette } from '@/lib/theme'

// Savings circles go by many names; none is the default.
const NAMES = ['chama', 'tanda', 'susu', 'committee', 'hui', 'paluwagan', 'stokvel', 'esusu', 'arisan', 'tontine', 'equb', 'kye', 'chit']
const ROUNDS = [
  { value: 120, key: 'demo2min' as const },
  { value: 86_400, key: 'daily' as const },
  { value: 7 * 86_400, key: 'weekly' as const },
  { value: 30 * 86_400, key: 'monthly' as const },
]

export default function Create() {
  const { prefs, t } = usePrefs()
  const p = usePalette()
  const { account } = useWallet()
  const rates = useRates()
  const badge = useSeekerBadge(account?.address)
  const { run, busy } = useTx()
  const [name, setName] = useState('chama')
  const [custom, setCustom] = useState('')
  const [amount, setAmount] = useState('10')
  const [members, setMembers] = useState(4)
  const [roundSecs, setRoundSecs] = useState(120)
  const [created, setCreated] = useState<Address | null>(null)

  const contribution = fromUsdc(Math.max(0, Number(amount) || 0))
  const prot = protectionFor(members)
  const localName = (name === 'custom' ? custom.trim() : name).slice(0, 24) || 'circle'
  const valid = contribution > 0n && !!account
  const pot = contribution * BigInt(members)

  if (created) {
    return (
      <Screen footer={<Button title={t('done')} icon="arrow-right" onPress={() => router.replace({ pathname: '/circle/[id]', params: { id: created } })} />}>
        <Header eyebrow="Circle created" title={localName} subtitle={t('shareInvite')} />
        <InviteCard circle={created} name={localName} />
      </Screen>
    )
  }

  const submit = async () => {
    if (!account) return
    let circle: Address | null = null
    const sig = await run(
      {
        title: t('createCircle'),
        amount: `${fmtUsdc(contribution)} (${fmtLocal(contribution, prefs.currency, rates.data)})`,
        circle: localName,
        recipient: t('vaultRecipient'),
        lines: [t('collateralLine', { amount: fmtUsdc(contribution) })],
      },
      async () => {
        const r = await createCircleIxs(account.address, { contribution, maxMembers: members, roundSecs: BigInt(roundSecs), localName, verifiedSeeker: Boolean(badge.data) })
        circle = r.circle
        return r.ixs
      },
      { quiet: true },
    )
    if (sig && circle) setCreated(circle)
  }

  return (
    <Screen footer={<Button testID="create-submit" icon="check" title={t('createAndLock', { amount: fmtUsdc(contribution) })} onPress={submit} loading={busy} disabled={!valid} />}>
      <Header title={t('createCircle')} subtitle="Everyone pays the same amount each round; the pot turns until everyone has had it once." />

      <Section title={t('circleName')}>
        <Choice scroll options={[...NAMES.map((n) => ({ value: n, label: n })), { value: 'custom', label: t('custom') }]} value={name} onChange={setName} />
        {name === 'custom' ? <Field label={t('custom')} value={custom} onChangeText={setCustom} maxLength={24} placeholder="Family circle" /> : null}
      </Section>

      <Field label={t('amountPerRound')} big value={amount} onChangeText={setAmount} keyboardType="decimal-pad" testID="amount-input" suffix="USDC" hint={`≈ ${fmtLocal(contribution, prefs.currency, rates.data)} each round`} />

      <Section title={t('members')}>
        <Segmented options={[2, 3, 4, 5, 6, 8, 10].map((n) => ({ value: n, label: String(n) }))} value={members} onChange={setMembers} />
      </Section>

      <Section title={t('roundLength')}>
        <Segmented options={ROUNDS.map((r) => ({ value: r.value, label: t(r.key).replace(' (demo)', '') }))} value={roundSecs} onChange={setRoundSecs} />
        {roundSecs === 120 ? <T v="small" faint>2-minute rounds are for demos on devnet.</T> : null}
      </Section>

      <Card>
        <Row gap={space.md}>
          <MemberDots seats={members} filled={members} current={0} size={56} />
          <View style={{ flex: 1 }}>
            <T v="label" muted>{t('pot')}</T>
            <T v="title">{fmtLocal(pot, prefs.currency, rates.data)}</T>
            <T v="small" muted>{fmtUsdc(pot)} · {t('payoutFixed')}</T>
          </View>
        </Row>
        <Divider />
        <KV k="Your collateral" v={fmtUsdc(contribution)} />
        <KV k="Held back from each pot" v={`${prot.holdbackBps / 100}%`} />
        <KV k="Shared reserve cut" v={`${prot.reserveBps / 100}%`} />
        <Row gap={8} style={{ alignItems: 'flex-start', paddingTop: 4 }}>
          <Icon name="shield" size={16} color={p.green} />
          <T v="small" muted style={{ flex: 1 }}>{t('protectionBody', { holdback: prot.holdbackBps / 100, reserve: prot.reserveBps / 100 })}</T>
        </Row>
      </Card>
    </Screen>
  )
}
