import type { Address } from '@solana/kit'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { Button, Card, Choice, Field, Header, KV, T, Screen } from '@/components/ui'
import { InviteCard } from '@/components/invite'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { useSeekerBadge } from '@/lib/seeker'
import { fmtLocal, fmtUsdc, fromUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { createCircleIxs, protectionFor } from '@/lib/turn'

// Savings circles go by many names; none is the default.
const NAMES = ['tanda', 'susu', 'esusu', 'chama', 'stokvel', 'hui', 'kye', 'arisan', 'paluwagan', 'tontine', 'equb', 'committee', 'chit']
const ROUNDS = [
  { value: 120, key: 'demo2min' as const },
  { value: 86_400, key: 'daily' as const },
  { value: 7 * 86_400, key: 'weekly' as const },
  { value: 30 * 86_400, key: 'monthly' as const },
]

export default function Create() {
  const { prefs, t } = usePrefs()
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

  if (created) {
    return (
      <Screen>
        <Header title={localName} subtitle={t('shareInvite')} />
        <InviteCard circle={created} name={localName} />
        <Button title={t('done')} onPress={() => router.replace({ pathname: '/circle/[id]', params: { id: created } })} />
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
        const r = await createCircleIxs(account.address, {
          contribution,
          maxMembers: members,
          roundSecs: BigInt(roundSecs),
          localName,
          verifiedSeeker: Boolean(badge.data),
        })
        circle = r.circle
        return r.ixs
      },
      { quiet: true },
    )
    if (sig && circle) setCreated(circle)
  }

  return (
    <Screen footer={<Button testID="create-submit" title={t('createAndLock', { amount: fmtUsdc(contribution) })} onPress={submit} loading={busy} disabled={!valid} />}>
      <Header title={t('createCircle')} />
      <Card>
        <T v="heading">{t('circleName')}</T>
        <Choice options={[...NAMES.map((n) => ({ value: n, label: n })), { value: 'custom', label: t('custom') }]} value={name} onChange={setName} />
        {name === 'custom' ? <Field label={t('custom')} value={custom} onChangeText={setCustom} maxLength={24} placeholder="Family circle" /> : null}
      </Card>
      <Card>
        <Field label={t('amountPerRound')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" testID="amount-input" />
        <T v="small" muted>≈ {fmtLocal(contribution, prefs.currency, rates.data)}</T>
        <T v="heading">{t('members')}</T>
        <Choice options={[2, 3, 4, 5, 6, 8, 10].map((n) => ({ value: n, label: String(n) }))} value={members} onChange={setMembers} />
        <T v="heading">{t('roundLength')}</T>
        <Choice options={ROUNDS.map((r) => ({ value: r.value, label: t(r.key) }))} value={roundSecs} onChange={setRoundSecs} />
        <T v="heading">{t('payoutOrder')}</T>
        <T muted>{t('payoutFixed')}</T>
      </Card>
      <Card tone="teal">
        <T v="heading">{t('protection')}</T>
        <T v="small">{t('protectionBody', { holdback: prot.holdbackBps / 100, reserve: prot.reserveBps / 100 })}</T>
        <View>
          <KV k={t('pot')} v={fmtUsdc(contribution * BigInt(members))} />
          <KV k="Collateral" v={fmtUsdc(contribution)} />
        </View>
      </Card>
    </Screen>
  )
}
