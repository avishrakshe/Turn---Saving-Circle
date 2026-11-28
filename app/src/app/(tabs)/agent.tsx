import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Address } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Banner, Button, Card, Choice, Divider, Header, Icon, KV, ListRow, Pill, Row, Screen, Section, Segmented, T, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { askAgent, decisionHash, logDecision, type AgentReply } from '@/lib/agent'
import { CONFIG, hasBackend } from '@/lib/config'
import { useMyCircles } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { approveAutopayIxs, ataOf, CircleStatus, contributeIxs, getTokenInfos, memoIx, revokeAutopayIxs } from '@/lib/turn'
import { fonts, radius, space, usePalette } from '@/lib/theme'

type LogEntry = { kind: string; hash: string; sig: string; at: number }
const LOG_KEY = 'turn.agent.log'
const SUGGESTIONS = ['When is my turn?', 'How much do I owe?', 'Pay my share']
/** Timestamp for log entries (event handlers only). */
const nowMs = () => Date.now()

export default function Agent() {
  const params = useLocalSearchParams<{ circle?: string }>()
  const { prefs, t } = usePrefs()
  const p = usePalette()
  const { account, rpc } = useWallet()
  const rates = useRates()
  const qc = useQueryClient()
  const mine = useMyCircles(account?.address)
  const { run, busy } = useTx()
  const active = (mine.data ?? []).filter((v) => v.circle.status === CircleStatus.Active || v.circle.status === CircleStatus.Forming)
  const [selected, setSelected] = useState<string | undefined>(params.circle)
  const view = active.find((v) => v.address === selected) ?? active[0]
  const [rounds, setRounds] = useState(1)
  const [msg, setMsg] = useState('')
  const [chat, setChat] = useState<{ q: string; a: AgentReply }[]>([])
  const [asking, setAsking] = useState(false)

  const token = useQuery({
    enabled: !!account,
    queryKey: ['my-token', account?.address],
    queryFn: async () => (await getTokenInfos(rpc, [await ataOf(account!.address)]))[0],
  })
  const log = useQuery({ queryKey: ['agent-log'], queryFn: async () => JSON.parse((await AsyncStorage.getItem(LOG_KEY)) ?? '[]') as LogEntry[] })
  const remember = async (e: LogEntry) => {
    const prev = log.data ?? []
    await AsyncStorage.setItem(LOG_KEY, JSON.stringify([e, ...prev].slice(0, 20)))
    qc.invalidateQueries({ queryKey: ['agent-log'] })
  }

  if (!account) return <Screen back={false}><Banner tone="warning" text="Connect a wallet first." /></Screen>
  const local = (u: bigint) => fmtLocal(u, prefs.currency, rates.data)
  const c = view?.circle
  const remaining = c ? Math.max(1, c.memberCount - c.currentRound) : 1
  const allowance = c ? c.contribution * BigInt(Math.min(rounds, remaining)) : 0n
  const delegatedHere = token.data?.delegate === view?.address

  const enable = async () => {
    if (!view || !c) return
    const decision = { kind: 'autopay', circle: view.address, wallet: account.address, input: { contribution: c.contribution.toString(), rounds }, output: { allowance: allowance.toString(), delegate: view.address } }
    const hash = await decisionHash(decision)
    const sig = await run(
      {
        title: t('enableAutopay', { amount: fmtUsdc(allowance), rounds: Math.min(rounds, remaining) }),
        amount: `${fmtUsdc(allowance)} max`,
        circle: c.localName,
        recipient: `Delegate: the circle program account ${short(view.address)}. It can only pull what you owe each round, via the turn program.`,
        lines: [`Decision hash ${hash.slice(0, 12)}… written with SPL Memo`],
      },
      async () => [...(await approveAutopayIxs(account.address, view.address as Address, allowance)), memoIx(account.address, `turn:agent:v1:autopay:${hash}`)],
    )
    if (sig) {
      await remember({ kind: 'autopay', hash, sig, at: nowMs() })
      logDecision({ wallet: account.address, kind: 'autopay', payload: decision, hash, txSig: sig })
      token.refetch()
    }
  }

  const revoke = async () => {
    const sig = await run({ title: t('revoke'), recipient: 'Removes every allowance on your USDC account.' }, () => revokeAutopayIxs(account.address))
    if (sig) token.refetch()
  }

  const ask = async (q = msg) => {
    if (!q.trim()) return
    setAsking(true)
    try {
      const a = await askAgent({ wallet: account.address, message: q, lang: prefs.lang, currency: prefs.currency })
      setChat((h) => [{ q, a }, ...h])
      setMsg('')
    } catch {
      setChat((h) => [{ q, a: { text: 'The assistant is unavailable right now. Auto-pay and the decision log below still work.' } }, ...h])
    } finally {
      setAsking(false)
    }
  }

  const payPrepared = async (prep: NonNullable<AgentReply['prepare']>) => {
    const amount = BigInt(prep.amount)
    const decision = { kind: 'pay-my-share', circle: prep.circle, wallet: account.address, output: { amount: prep.amount } }
    const hash = await decisionHash(decision)
    const sig = await run(
      { title: t('contribute', { amount: local(amount) }), amount: `${local(amount)} · ${fmtUsdc(amount)}`, circle: active.find((v) => v.address === prep.circle)?.circle.localName, recipient: t('vaultRecipient'), lines: ['Prepared by the Circle Agent. You sign; the agent never does.'] },
      async () => [...(await contributeIxs(account.address, prep.circle as Address, amount)), memoIx(account.address, `turn:agent:v1:pay:${hash}`)],
    )
    if (sig) remember({ kind: 'pay-my-share', hash, sig, at: nowMs() })
  }

  return (
    <Screen back={false}>
      <Header title={t('agent')} subtitle="Capped auto-pay, answers about your circles, and a verifiable log of every decision." />

      <Section title={t('autopay')}>
        <Card>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: p.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="repeat" size={20} color={p.green} />
            </View>
            <T v="small" muted style={{ flex: 1 }}>{t('autopayBody')}</T>
          </Row>
          {active.length > 1 ? <Choice scroll options={active.map((v) => ({ value: v.address, label: v.circle.localName || short(v.address) }))} value={view?.address ?? ''} onChange={setSelected} /> : null}
          {view && c ? (
            <>
              <Divider />
              <KV k={t('circle')} v={c.localName} />
              <KV k={t('perRound')} v={`${local(c.contribution)} · ${fmtUsdc(c.contribution)}`} />
              <Segmented options={[{ value: 1, label: 'This round' }, { value: remaining, label: `All ${remaining} remaining` }]} value={rounds} onChange={setRounds} />
              <KV k="Allowance to approve" v={fmtUsdc(allowance)} strong />
              {token.data?.delegate ? (
                <Banner tone={delegatedHere ? 'green' : 'warning'} icon={delegatedHere ? 'check-circle' : 'alert-circle'} text={`${t('allowance', { amount: fmtUsdc(token.data.delegatedAmount) })} → ${delegatedHere ? c.localName : short(token.data.delegate)}`} />
              ) : null}
              <Button testID="enable-autopay" kind="accent" icon="check" title={t('enableAutopay', { amount: fmtUsdc(allowance), rounds: Math.min(rounds, remaining) })} onPress={enable} loading={busy} />
              {token.data?.delegate ? <Button kind="danger" icon="x" title={t('revoke')} onPress={revoke} /> : null}
              <T v="small" faint>One SPL allowance per wallet: approving a new circle replaces the previous approval.</T>
            </>
          ) : (
            <T muted>{t('noCircles')}</T>
          )}
        </Card>
      </Section>

      <Section title={t('askAgent')}>
        <Card>
          {hasBackend() ? (
            <>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {SUGGESTIONS.map((s) => (
                  <Pressable key={s} onPress={() => ask(s)} disabled={asking} style={{ borderRadius: 999, borderWidth: 0.5, borderColor: p.lineStrong, paddingHorizontal: 12, paddingVertical: 8 }}>
                    <T v="small">{s}</T>
                  </Pressable>
                ))}
              </Row>
              <Row gap={8} style={{ borderRadius: radius.md, borderWidth: 0.5, borderColor: p.lineStrong, paddingLeft: 14, paddingRight: 6, backgroundColor: p.paper }}>
                <TextInput value={msg} onChangeText={setMsg} onSubmitEditing={() => ask()} placeholder="Ask anything about your circles" placeholderTextColor={p.inkFaint} style={{ flex: 1, paddingVertical: 12, color: p.ink, fontFamily: fonts.regular, fontSize: 15 }} />
                <Button size="sm" icon={asking ? undefined : 'send'} title={asking ? '…' : 'Ask'} onPress={() => ask()} disabled={!msg.trim() || asking} />
              </Row>
              {chat.map((m, i) => (
                <View key={i} style={{ gap: 6, paddingTop: 4 }}>
                  <View style={{ alignSelf: 'flex-end', backgroundColor: p.ink, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 8, maxWidth: '85%' }}>
                    <T v="small" color={p.paper}>{m.q}</T>
                  </View>
                  <View style={{ alignSelf: 'flex-start', backgroundColor: p.paperSunk, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 10, maxWidth: '92%', gap: 8 }}>
                    <T v="small">{m.a.text}</T>
                    {m.a.audioUrl ? <Button kind="ghost" size="sm" icon="play" title="Listen" onPress={() => Linking.openURL(m.a.audioUrl!)} /> : null}
                    {m.a.prepare ? <Button size="sm" icon="check" title={`Review and sign ${fmtUsdc(BigInt(m.a.prepare.amount))}`} onPress={() => payPrepared(m.a.prepare!)} /> : null}
                  </View>
                </View>
              ))}
            </>
          ) : (
            <T v="small" muted>{t('agentUnavailable')}</T>
          )}
        </Card>
      </Section>

      <Section title={t('decisionLog')}>
        <Card style={{ paddingVertical: 4 }}>
          <T v="small" muted style={{ paddingTop: 12 }}>{t('decisionLogBody')}</T>
          {(log.data ?? []).map((e) => (
            <ListRow key={e.sig} icon="hash" title={`${e.kind} · ${new Date(e.at).toLocaleString()}`} subtitle={`sha256 ${e.hash.slice(0, 16)}…`} right={<Pill text="Explorer" tone="green" icon="external-link" />} onPress={() => Linking.openURL(CONFIG.explorer(`tx/${e.sig}`))} />
          ))}
          {!log.data?.length ? <T v="small" faint style={{ paddingVertical: 12 }}>No decisions yet.</T> : null}
        </Card>
      </Section>
    </Screen>
  )
}
