import type { Address } from '@solana/kit'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { parseInvite } from '@/components/invite'
import { Avatar, Banner, Button, Card, Divider, Field, Header, Icon, KV, ListRow, MemberDots, Pill, Row, Screen, Section, T, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { decisionHash, logDecision, riskSummary, useScamCheck } from '@/lib/agent'
import { hasBackend } from '@/lib/config'
import { periodLabel, useCircle } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { useSeekerBadge } from '@/lib/seeker'
import { CircleStatus, joinIxs, memoIx } from '@/lib/turn'
import { radius, space, usePalette } from '@/lib/theme'

export default function Join() {
  const params = useLocalSearchParams<{ circle?: string }>()
  const [circle, setCircle] = useState<Address | null>(params.circle ? parseInvite(params.circle) : null)
  return circle ? <JoinReview circle={circle} /> : <Scanner onFound={setCircle} />
}

function Scanner({ onFound }: { onFound: (a: Address) => void }) {
  const { t } = usePrefs()
  const p = usePalette()
  const [perm, request] = useCameraPermissions()
  const [text, setText] = useState('')
  const pasted = parseInvite(text.trim())
  return (
    <Screen footer={<Button title={t('continue')} icon="arrow-right" disabled={!pasted} onPress={() => onFound(pasted!)} />}>
      <Header title={t('scanInvite')} subtitle="Point the camera at a Turn invite QR code." />
      <View style={{ height: 340, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: p.ink, alignItems: 'center', justifyContent: 'center' }}>
        {perm?.granted ? (
          <>
            <CameraView
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                const a = parseInvite(data)
                if (a) onFound(a)
              }}
            />
            <View pointerEvents="none" style={{ width: 210, height: 210, borderRadius: 28, borderWidth: 3, borderColor: p.sun }} />
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: space.md, padding: space.xl }}>
            <Icon name="camera" size={34} color={p.paper} />
            <T color={p.paper} style={{ textAlign: 'center' }}>Turn needs the camera only to scan invite codes.</T>
            <Button kind="sun" size="sm" title="Allow camera" onPress={request} />
          </View>
        )}
      </View>
      <Field label="Or paste an invite link" value={text} onChangeText={setText} autoCapitalize="none" placeholder="turn://join?circle=…" />
    </Screen>
  )
}

function JoinReview({ circle }: { circle: Address }) {
  const { prefs, t } = usePrefs()
  const p = usePalette()
  const { account } = useWallet()
  const rates = useRates()
  const view = useCircle(circle)
  const badge = useSeekerBadge(account?.address)
  const { run, busy } = useTx()
  const [inviteText, setInviteText] = useState('')
  const scam = useScamCheck()

  if (view.isLoading || !view.data) {
    return <Screen>{view.isLoading ? <ActivityIndicator color={p.green} style={{ marginTop: 80 }} /> : <Banner tone="warning" text="Circle not found on devnet." />}</Screen>
  }
  const v = view.data
  const c = v.circle
  const local = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const risk = riskSummary(v, scam.data ?? null)
  const already = !!account && v.members.some((m) => m.wallet === account.address)
  const canJoin = c.status === CircleStatus.Forming && c.memberCount < c.maxMembers && !already
  const riskTone = risk.output.level === 'low' ? 'success' : risk.output.level === 'medium' ? 'warning' : 'danger'

  const join = async () => {
    if (!account) return
    const decision = { kind: 'join-risk', circle, wallet: account.address, input: risk.input, output: risk.output }
    const hash = await decisionHash(decision)
    const sig = await run(
      {
        title: `${t('join')}: ${c.localName}`,
        amount: `${fmtUsdc(c.contribution)} (${local(c.contribution)})`,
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

  const footer = canJoin ? (
    <Button testID="join-submit" icon="user-plus" title={`${t('join')} · ${fmtUsdc(c.contribution)}`} onPress={join} loading={busy} />
  ) : already ? (
    <Button title="Open circle" icon="arrow-right" onPress={() => router.replace({ pathname: '/circle/[id]', params: { id: circle } })} />
  ) : undefined

  return (
    <Screen footer={footer}>
      <Row gap={space.md}>
        <MemberDots seats={c.maxMembers} filled={c.memberCount} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label" muted>{t('forming', { count: c.memberCount, n: c.maxMembers })}</T>
          <T v="display" numberOfLines={2}>{c.localName || 'Circle'}</T>
        </View>
      </Row>
      {!canJoin && !already ? <Banner tone="warning" text="This circle is not accepting members." /> : null}

      <Section title={t('commitment')}>
        <Card>
          <Row style={{ alignItems: 'flex-end', gap: 6 }}>
            <T v="title" style={{ fontSize: 34, lineHeight: 38 }}>{local(c.contribution)}</T>
            <T muted style={{ paddingBottom: 4 }}>/ {periodLabel(c.roundSecs)} · {c.maxMembers} rounds</T>
          </Row>
          <Divider />
          <KV k="Collateral (returned at the end)" v={fmtUsdc(c.contribution)} />
          <KV k="Pot each round" v={local(c.contribution * BigInt(c.maxMembers))} strong />
          <KV k={t('yourPosition')} v={`≈ #${c.memberCount + 1} of ${c.maxMembers}`} />
          <T v="small" faint>{t('protectionBody', { holdback: c.holdbackBps / 100, reserve: c.reserveBps / 100 })}</T>
        </Card>
      </Section>

      <Section title="Risk explainer">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <Icon name="shield" size={18} color={p.green} />
              <T v="heading">Circle Agent check</T>
            </Row>
            <Pill text={risk.output.level} tone={riskTone} />
          </Row>
          {risk.output.reasons.map((r) => (
            <Row key={r} gap={8} style={{ alignItems: 'flex-start' }}>
              <Icon name="check" size={14} color={p.inkMuted} />
              <T v="small" style={{ flex: 1 }}>{r}</T>
            </Row>
          ))}
          <T v="small" faint>The input and result are hashed (SHA-256) and written on-chain with your join transaction.</T>
        </Card>
      </Section>

      <Section title={t('memberHistory')}>
        <Card style={{ paddingVertical: 4 }}>
          {v.members.map((m, i) => {
            const rep = v.reps[m.wallet]
            return (
              <View key={m.wallet}>
                {i > 0 ? <Divider inset={52} /> : null}
                <ListRow
                  leading={<Avatar label={m.wallet} index={i} size={38} />}
                  title={short(m.wallet)}
                  subtitle={!rep || (rep.circlesCompleted === 0 && rep.defaults === 0) ? t('noHistory') : `${t('completed', { n: rep.circlesCompleted })} · ${t('defaults', { n: rep.defaults })}`}
                  right={rep && rep.defaults > 0 ? <Pill text={t('defaulted')} tone="danger" /> : <Pill text="Clean" tone="success" />}
                />
              </View>
            )
          })}
        </Card>
      </Section>

      <Section title={t('scamCheck')}>
        <Card>
          {hasBackend() ? (
            <View style={{ gap: space.md }}>
              <Field label="Paste the invite message you received (optional)" value={inviteText} onChangeText={setInviteText} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
              <Button kind="secondary" icon="search" title="Check the links" loading={scam.isPending} disabled={!inviteText.trim()} onPress={() => scam.mutate({ circle, text: inviteText })} />
              {scam.isError ? <Banner tone="warning" text="The safety check is unavailable right now. You can still review the circle above." /> : null}
              {scam.data ? (
                <View style={{ gap: 6 }}>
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
      </Section>
    </Screen>
  )
}
