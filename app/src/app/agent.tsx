import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Address } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { Banner, Button, Card, Choice, Field, Header, KV, Pill, Row, T, Screen, short } from '@/components/ui'
import { useTx } from '@/components/use-tx'
import { useWallet } from '@/components/wallet'
import { askAgent, decisionHash, logDecision, type AgentReply } from '@/lib/agent'
import { CONFIG, hasBackend } from '@/lib/config'
import { useMyCircles } from '@/lib/hooks'
import { fmtLocal, fmtUsdc, useRates } from '@/lib/money'
import { usePrefs } from '@/lib/prefs'
import { approveAutopayIxs, ataOf, CircleStatus, contributeIxs, getTokenInfos, memoIx, revokeAutopayIxs } from '@/lib/turn'

type LogEntry = { kind: string; hash: string; sig: string; at: number }
const LOG_KEY = 'turn.agent.log'

export default function Agent() {
  const params = useLocalSearchParams<{ circle?: string }>()
  const { prefs, t } = usePrefs()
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

  if (!account) return <Screen><T>Connect a wallet first.</T></Screen>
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
      await remember({ kind: 'autopay', hash, sig, at: Date.now() })
      logDecision({ wallet: account.address, kind: 'autopay', payload: decision, hash, txSig: sig })
      token.refetch()
    }
  }

  const revoke = async () => {
    const sig = await run({ title: t('revoke'), recipient: 'Removes every allowance on your USDC account.' }, () => revokeAutopayIxs(account.address))
    if (sig) token.refetch()
  }

  const ask = async () => {
    if (!msg.trim()) return
    setAsking(true)
    try {
      const a = await askAgent({ wallet: account.address, message: msg, lang: prefs.lang, currency: prefs.currency })
      setChat((h) => [{ q: msg, a }, ...h])
      setMsg('')
    } catch (e) {
      setChat((h) => [{ q: msg, a: { text: `Agent error: ${e instanceof Error ? e.message : String(e)}` } }, ...h])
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
    if (sig) remember({ kind: 'pay-my-share', hash, sig, at: Date.now() })
  }

  return (
    <Screen>
      <Header title={t('agent')} />

      <Card tone="teal">
        <T v="heading">{t('autopay')}</T>
        <T v="small">{t('autopayBody')}</T>
        {active.length > 1 ? <Choice options={active.map((v) => ({ value: v.address, label: v.circle.localName || short(v.address) }))} value={view?.address ?? ''} onChange={setSelected} /> : null}
        {view && c ? (
          <>
            <KV k={t('circle')} v={c.localName} />
            <KV k="Per round" v={`${local(c.contribution)} · ${fmtUsdc(c.contribution)}`} />
            <Choice options={[{ value: 1, label: 'This round' }, { value: remaining, label: `All ${remaining} remaining` }]} value={rounds} onChange={setRounds} />
            <KV k="Allowance to approve" v={fmtUsdc(allowance)} strong />
            {token.data?.delegate ? (
              <Banner tone={delegatedHere ? 'teal' : 'warning'} text={`${t('allowance', { amount: fmtUsdc(token.data.delegatedAmount) })} → ${delegatedHere ? c.localName : short(token.data.delegate)}`} />
            ) : null}
            <Button testID="enable-autopay" kind="teal" title={t('enableAutopay', { amount: fmtUsdc(allowance), rounds: Math.min(rounds, remaining) })} onPress={enable} loading={busy} />
            {token.data?.delegate ? <Button kind="danger" title={t('revoke')} onPress={revoke} /> : null}
            <T v="small" muted>One SPL allowance per wallet: approving a new circle replaces the previous approval.</T>
          </>
        ) : (
          <T muted>{t('noCircles')}</T>
        )}
      </Card>

      <Card>
        <T v="heading">{t('askAgent')}</T>
        {hasBackend() ? (
          <>
            <Field label="“When is my turn?” · “How much do I owe?” · “Pay my share”" value={msg} onChangeText={setMsg} onSubmitEditing={ask} />
            <Button kind="secondary" title="Ask" onPress={ask} loading={asking} />
            {chat.map((m, i) => (
              <View key={i} style={{ gap: 4, paddingTop: 8 }}>
                <T v="small" muted>You: {m.q}</T>
                <T>{m.a.text}</T>
                {m.a.audioUrl ? <Button kind="ghost" title="▶ Listen" onPress={() => Linking.openURL(m.a.audioUrl!)} /> : null}
                {m.a.prepare ? <Button title={`Review and sign ${fmtUsdc(BigInt(m.a.prepare.amount))}`} onPress={() => payPrepared(m.a.prepare!)} /> : null}
              </View>
            ))}
          </>
        ) : (
          <T v="small" muted>{t('agentUnavailable')}</T>
        )}
      </Card>

      <Card>
        <T v="heading">{t('decisionLog')}</T>
        <T v="small" muted>{t('decisionLogBody')}</T>
        {(log.data ?? []).map((e) => (
          <Pressable key={e.sig} onPress={() => Linking.openURL(CONFIG.explorer(`tx/${e.sig}`))}>
            <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <View>
                <T v="small">{e.kind} · {new Date(e.at).toLocaleString()}</T>
                <T v="small" muted>sha256 {e.hash.slice(0, 16)}…</T>
              </View>
              <Pill text="Explorer ↗" tone="teal" />
            </Row>
          </Pressable>
        ))}
        {!log.data?.length ? <T v="small" muted>—</T> : null}
      </Card>
    </Screen>
  )
}
