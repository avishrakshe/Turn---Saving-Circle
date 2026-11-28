import { Button, Card, KV, T } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { CircleStatus, releaseIxs, type CircleView } from '@/lib/turn'
import { usePalette } from '@/lib/theme'

/** Screen 7: what you received, what is held back, and when it is released. */
export function PayoutPanel({ view, wallet }: { view: CircleView; wallet: string }) {
  const { prefs, t } = usePrefs()
  const p = usePalette()
  const rates = useRates()
  const { run, busy } = useTx()
  const c = view.circle
  const me = view.members.find((m) => m.wallet === wallet)
  if (!me) return null
  const pos = c.roster.findIndex((r) => r.wallet === wallet)
  const pot = c.contribution * BigInt(c.memberCount)
  const cut = (pot * BigInt(c.reserveBps)) / 10_000n
  const hold = (pot * BigInt(c.holdbackBps)) / 10_000n
  const allPaid = me.paidRounds === (1n << BigInt(c.memberCount)) - 1n
  const releasable = me.heldBack > 0n && allPaid && me.debt === 0n && !me.defaulted
  const local = (u: bigint) => `${fmtLocal(u, prefs.currency, rates.data)} · ${fmtUsdc(u)}`

  return (
    <Card tone={me.received ? 'teal' : undefined}>
      <T v="heading">{t('payout')}</T>
      {me.received ? (
        <>
          <T>{t('payoutReceived', { amount: local(pot - cut - hold) })}</T>
          <KV k={t('heldBack', { amount: '' }).trim()} v={local(me.heldBack)} strong />
          <T v="small" muted>{t('heldBackRule')}</T>
        </>
      ) : (
        <>
          <KV k={t('yourPosition')} v={pos >= 0 ? `#${pos + 1} · round ${pos + 1}` : '—'} />
          <KV k="Pot" v={local(pot)} />
          <KV k="Reserve cut" v={`− ${local(cut)}`} />
          <KV k="Held back until you have paid every round" v={`− ${local(hold)}`} />
          {me.debt > 0n ? <KV k="Debt to reserve" v={`− ${local(me.debt)}`} /> : null}
          <KV k="Paid to you on your turn" v={local(pot - cut - hold - me.debt)} strong />
        </>
      )}
      {me.defaulted ? <T color={p.danger}>{t('defaulted')}: collateral and holdback were used to pay the others.</T> : null}
      {releasable ? (
        <Button testID="release" title={t('release', { amount: fmtUsdc(me.heldBack) })} loading={busy} onPress={() => run({ title: t('release', { amount: fmtUsdc(me.heldBack) }), amount: local(me.heldBack), circle: c.localName, recipient: wallet }, () => releaseIxs(wallet as any, view.address))} />
      ) : null}
      {c.status === CircleStatus.Closed && !me.settled ? <T v="small" muted>Use “Run the circle” to refund collateral + your reserve share.</T> : null}
    </Card>
  )
}
