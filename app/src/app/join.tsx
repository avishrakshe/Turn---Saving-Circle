import type { Address } from '@solana/kit'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { parseInvite } from '@/components/invite'
import { Avatar, Banner, Button, Card, Field, Header, Pill, Row, T, Screen, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { decisionHash, logDecision, riskSummary, useScamCheck } from '@/lib/agent'
import { hasBackend } from '@/lib/config'
import { periodLabel, useCircle } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { useSeekerBadge } from '@/lib/seeker'
import { CircleStatus, joinIxs, memoIx } from '@/lib/turn'
import { radius, space } from '@/lib/theme'

export default function Join() {
  const params = useLocalSearchParams<{ circle?: string }>()
  const [circle, setCircle] = useState<Address | null>(params.circle ? parseInvite(params.circle) : null)
  return circle ? <JoinReview circle={circle} /> : <Scanner onFound={setCircle} />
}

function Scanner({ onFound }: { onFound: (a: Address) => void }) {
  const { t } = usePrefs()
  const [perm, request] = useCameraPermissions()
  const [text, setText] = useState('')
  return (
    <Screen>
      <Header title={t('scanInvite')} />
      {perm?.granted ? (
        <View style={{ height: 320, borderRadius: radius.lg, overflow: 'hidden' }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              const a = parseInvite(data)
              if (a) onFound(a)
            }}
          />
        </View>
      ) : (
        <Button title="Allow camera" onPress={request} />
      )}
      <Field label="Or paste an invite link" value={text} onChangeText={setText} autoCapitalize="none" placeholder="turn://join?circle=…" />
      <Button title={t('continue')} kind="secondary" disabled={!parseInvite(text.trim())} onPress={() => onFound(parseInvite(text.trim())!)} />
    </Screen>
  )
}

function JoinReview({ circle }: { circle: Address }) {
  const { prefs, t } = usePrefs()
  const { account } = useWallet()
  const rates = useRates()
  const view = useCircle(circle)
  const badge = useSeekerBadge(account?.address)
  const { run, busy } = useTx()
  const [inviteText, setInviteText] = useState('')
  const scam = useScamCheck()

  if (view.isLoading || !view.data) return <Screen>{view.isLoading ? <ActivityIndicator /> : <T>Circle not found on devnet.</T>}</Screen>
  const v = view.data
  const c = v.circle
  const money = (u: bigint) => `${fmtUsdc(u)} (${fmtLocal(u, prefs.currency, rates.data)})`
  const risk = riskSummary(v, scam.data ?? null)
  const already = !!account && v.members.some((m) => m.wallet === account.address)
  const canJoin = c.status === CircleStatus.Forming && c.memberCount < c.maxMembers && !already

  const join = async () => {
    if (!account) return
    const decision = { kind: 'join-risk', circle, wallet: account.address, input: risk.input, output: risk.output }
    const hash = await decisionHash(decision)
    const sig = await run(
      {
        title: `${t('join')}: ${c.localName}`,
        amount: money(c.contribution),
        circle: c.localName,
        recipient: t('vaultRecipient'),
        lines: [t('collateralLine', { amount: fmtUsdc(c.contribution) }), `Risk: ${risk.output.level} · decision hash ${hash.slice(0, 12)}… (SPL Memo)`],
      },
      async () => [...(await joinIxs(account.address, circle, Boolean(badge.data))), memoIx(account.address, `turn:agent:v1:join-risk:${hash}`)],
    )
    if (sig) {
      logDecision({ wallet: account.address, kind: 'join-risk', payload: decision, hash, txSig: sig })
      router.replace({ pathname: '/circle/[id]', params: { id: circle } })
    }
  }

  return (
    <Screen footer={canJoin ? <Button testID="join-submit" title={`${t('join')} · ${fmtUsdc(c.contribution)}`} onPress={join} loading={busy} /> : undefined}>
      <Header title={c.localName || 'Circle'} subtitle={t('forming', { count: c.memberCount, n: c.maxMembers })} />
      {already ? <Button title="Open circle" onPress={() => router.replace({ pathname: '/circle/[id]', params: { id: circle } })} /> : null}
      {!canJoin && !already ? <Banner tone="warning" text="This circle is not accepting members." /> : null}

      <Card tone="marigold">
        <T v="label" muted>{t('commitment')}</T>
        <T v="heading">{t('commitmentLine', { amount: money(c.contribution), period: periodLabel(c.roundSecs), rounds: c.maxMembers })}</T>
        <T>{t('collateralLine', { amount: money(c.contribution) })}</T>
        <T>{t('turnLine', { pos: c.memberCount + 1, n: c.maxMembers })}</T>
        <T v="small" muted>{t('protectionBody', { holdback: c.holdbackBps / 100, reserve: c.reserveBps / 100 })}</T>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="heading">Risk explainer</T>
          <Pill text={risk.output.level} tone={risk.output.level === 'low' ? 'success' : risk.output.level === 'medium' ? 'warning' : 'danger'} />
        </Row>
        {risk.output.reasons.map((r) => (
          <T key={r} v="small">• {r}</T>
        ))}
        <T v="small" muted>The input and result are hashed (SHA-256) and written on-chain with your join transaction.</T>
      </Card>

      <Card>
        <T v="heading">{t('memberHistory')}</T>
        {v.members.map((m, i) => {
          const rep = v.reps[m.wallet]
          return (
            <Row key={m.wallet} style={{ justifyContent: 'space-between' }}>
              <Row>
                <Avatar label={m.wallet} index={i} size={32} />
                <T>{short(m.wallet)}</T>
              </Row>
              <T v="small" muted>
                {!rep || (rep.circlesCompleted === 0 && rep.defaults === 0)
                  ? t('noHistory')
                  : `${t('completed', { n: rep.circlesCompleted })} · ${t('defaults', { n: rep.defaults })}`}
              </T>
            </Row>
          )
        })}
      </Card>

      <Card>
        <T v="heading">{t('scamCheck')}</T>
        {hasBackend() ? (
          <View style={{ gap: space.sm }}>
            <Field label="Paste the invite message you received (optional)" value={inviteText} onChangeText={setInviteText} multiline style={{ minHeight: 80 }} />
            <Button kind="secondary" title="Check links with Firecrawl" loading={scam.isPending} disabled={!inviteText.trim()} onPress={() => scam.mutate({ circle, text: inviteText })} />
            {scam.data ? (
              <View style={{ gap: 4 }}>
                <Pill text={scam.data.risk === 'low' ? t('riskLow') : scam.data.risk === 'medium' ? t('riskMedium') : t('riskHigh')} tone={scam.data.risk === 'low' ? 'success' : scam.data.risk === 'medium' ? 'warning' : 'danger'} />
                {scam.data.reasons.map((r) => (
                  <T key={r} v="small">• {r}</T>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <T v="small" muted>{t('scamUnavailable')}</T>
        )}
      </Card>
    </Screen>
  )
}
