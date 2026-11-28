// Solana Actions (Blinks) + Solana Pay transaction requests for Turn circles: one endpoint, two standards.
//   GET  ?circle=<addr>                      → action card: circle state + the buttons that make sense right now
//   POST ?circle=<addr>&do=faucet|join|pay|remit|run  body { account }  → unsigned transaction for that wallet
//   POST ?circle=<addr>&do=done              body { account, signature } → "completed" card with the new state
// GET without `circle` shows the live demo circle. A Solana Pay QR is `solana:<this URL>&do=remit&member=<wallet>`:
// the GET gives the wallet its label + icon and the POST returns the same transaction a blink would.
// Every transaction is simulated first (compute-unit limit + priority fee), so failures arrive as plain sentences.
import type { ActionError, ActionGetResponse, ActionPostRequest, ActionPostResponse, CompletedAction, LinkedAction } from 'npm:@solana/actions-spec@2.4.2'
import { isAddress, type Address } from 'npm:@solana/kit@^8.6.0'
import {
  CircleStatus,
  FAUCET_AMOUNT,
  deadlineOf,
  faucetIx,
  hasPaid,
  joinIxs,
  liveDemoCircle,
  loadCircle,
  memberPda,
  nowSecs,
  owedNow,
  payIxs,
  planCrank,
  remitIxs,
  usdc,
  type CircleView,
} from '../_shared/circle.ts'
import { UserError, buildUnsignedTx, explainTxError } from '../_shared/tx.ts'

const BASE = `${Deno.env.get('SUPABASE_URL')}/functions/v1/actions`
const ICON = 'https://raw.githubusercontent.com/avishrakshe/Turn---Saving-Circle/main/app/assets/images/icon.png'
const DEVNET = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1' // CAIP-2 id of Solana devnet
const STATUS = ['Forming: waiting for members', 'Active', 'Completed', 'Closed']

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids, apikey, x-client-info',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.4',
  'X-Blockchain-Ids': DEVNET,
  'Content-Type': 'application/json',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS })
const fail = (message: string, status = 400) => reply({ message } satisfies ActionError, status)

const link = (circle: Address, action: string, extra = '') => `${BASE}?circle=${circle}&do=${action}${extra}`
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

function when(unix: bigint, now: bigint) {
  const d = Number(unix - now)
  const a = Math.abs(d)
  const txt = a < 3600 ? `${Math.floor(a / 60)}m ${a % 60}s` : a < 86_400 ? `${Math.floor(a / 3600)}h ${Math.floor((a % 3600) / 60)}m` : `${Math.floor(a / 86_400)}d`
  return d >= 0 ? `in ${txt}` : `${txt} ago`
}

function describe(v: CircleView) {
  const c = v.circle
  const now = nowSecs()
  const lines = [
    `${STATUS[c.status]} · ${c.memberCount}/${c.maxMembers} members · ${usdc(c.contribution)} USDC per round.`,
    'A Solana program holds the pot. If someone takes the pot and stops paying, their collateral, held-back share and the circle reserve still pay everyone else in full.',
  ]
  if (c.status === CircleStatus.Active) {
    const winner = c.roster[c.currentRound]?.wallet
    lines.splice(1, 0, `Round ${c.currentRound + 1}/${c.maxMembers}: ${c.paidCount}/${c.memberCount} paid, pot goes to ${winner ? short(winner) : '—'}, deadline ${when(deadlineOf(c), now)}.`)
  }
  lines.push('Devnet with test USDC only (no real money). Your wallet needs a little devnet SOL for fees.')
  return lines.join('\n')
}

function card(v: CircleView): ActionGetResponse {
  const c = v.circle
  const actions: LinkedAction[] = []
  if (c.status === CircleStatus.Forming && c.memberCount < c.maxMembers) {
    actions.push({ type: 'transaction', label: `Join (locks ${usdc(c.contribution)} USDC)`, href: link(v.address, 'join') })
  }
  if (c.status === CircleStatus.Active) {
    actions.push({ type: 'transaction', label: 'Pay my round', href: link(v.address, 'pay') })
    const unpaid = v.members.filter((m) => !hasPaid(m, c.currentRound))
    if (unpaid.length) {
      actions.push({
        type: 'transaction',
        label: 'Send',
        href: link(v.address, 'remit', '&member={member}'),
        parameters: [
          {
            type: 'select',
            name: 'member',
            label: "Pay a family member's round",
            required: true,
            options: unpaid.map((m) => ({ label: `${short(m.wallet)}: owes ${usdc(owedNow(c, m))} USDC`, value: m.wallet })),
          },
        ],
      })
    }
  }
  if (c.status !== CircleStatus.Forming) actions.push({ type: 'transaction', label: 'Run the circle', href: link(v.address, 'run') })
  actions.push({ type: 'transaction', label: `Get ${usdc(FAUCET_AMOUNT)} test USDC`, href: link(v.address, 'faucet') })
  return {
    type: 'action',
    icon: ICON,
    title: `Turn · ${c.localName || 'Savings circle'}`,
    description: describe(v),
    label: 'Turn',
    links: { actions },
  }
}

async function transactionFor(v: CircleView, account: Address, action: string, url: URL): Promise<{ ixs: Parameters<typeof buildUnsignedTx>[1]; message: string }> {
  const c = v.circle
  const me = v.members.find((m) => m.wallet === account)
  switch (action) {
    case 'faucet':
      return { ixs: [await faucetIx(account)], message: `${usdc(FAUCET_AMOUNT)} test USDC (daily cap per wallet).` }
    case 'join': {
      if (c.status !== CircleStatus.Forming) throw new UserError('This circle has already started. Open the Turn app to create or join another one.')
      if (me || v.circle.roster.some((r) => r.wallet === account)) throw new UserError('This wallet is already in the circle.')
      return { ixs: await joinIxs(v, account), message: `Joined "${c.localName}". ${usdc(c.contribution)} USDC is locked as collateral and comes back when the circle ends.` }
    }
    case 'pay': {
      if (!me) throw new UserError('This wallet is not a member of the circle. Use "Pay a family member\'s round" to pay for someone.')
      const owed = owedNow(c, me)
      if (owed === 0n) throw new UserError('You have already paid this round.')
      return { ixs: await payIxs(v, me, owed), message: `Paid ${usdc(owed)} USDC into the circle vault for round ${c.currentRound + 1}.` }
    }
    case 'remit': {
      const who = url.searchParams.get('member') ?? ''
      const m = v.members.find((x) => x.wallet === who)
      if (!m) throw new UserError('Pick a member of this circle.')
      const owed = owedNow(c, m)
      if (owed === 0n) throw new UserError(`${short(m.wallet)} has already paid this round.`)
      if (m.wallet === account) return { ixs: await payIxs(v, m, owed), message: `Paid ${usdc(owed)} USDC for your own round.` }
      const { ixs, autoCollect } = await remitIxs(v, account, m, owed)
      return {
        ixs,
        message: autoCollect
          ? `Sent ${usdc(owed)} USDC to ${short(m.wallet)}; their auto-pay moves it into the circle in this same transaction.`
          : `Sent ${usdc(owed)} USDC to ${short(m.wallet)} for their round (they pay it in with one tap).`,
      }
    }
    case 'run': {
      const steps = await planCrank(v, account)
      if (!steps.length) {
        const next = c.status === CircleStatus.Active ? ` Next step ${when(deadlineOf(c), nowSecs())}.` : ''
        throw new UserError(`Nothing is due yet.${next}`)
      }
      const kinds = [...new Set(steps.map((s) => s.kind))].join(', ')
      return { ixs: steps.map((s) => s.ix), message: `Ran ${steps.length} permissionless step(s): ${kinds}. Anyone can do this; it never moves funds anywhere the rules don't allow.` }
    }
    default:
      throw new UserError('Unknown action.')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: HEADERS })
  const url = new URL(req.url)
  try {
    const param = url.searchParams.get('circle')
    if (param && !isAddress(param)) return fail('Invalid circle address.')
    const circle = (param as Address | null) ?? (await liveDemoCircle())
    if (!circle) return reply({ type: 'action', icon: ICON, title: 'Turn', label: 'Turn', description: 'No circle is open right now.', disabled: true } satisfies ActionGetResponse)
    const view = await loadCircle(circle)
    if (!view) return fail('Circle not found on devnet.', 404)

    if (req.method === 'GET') return reply(card(view))
    if (req.method !== 'POST') return fail('Method not allowed.', 405)

    const body = (await req.json().catch(() => ({}))) as ActionPostRequest & { signature?: string }
    if (!body.account || !isAddress(body.account)) return fail('Missing or invalid "account".')
    const account = body.account as Address
    const action = url.searchParams.get('do') ?? ''

    if (action === 'done') {
      const fresh = card(view)
      const sig = body.signature ? `\nTransaction: https://explorer.solana.com/tx/${body.signature}?cluster=devnet` : ''
      const mine = await memberPda(view.address, account)
      return reply({
        type: 'completed',
        icon: ICON,
        title: fresh.title,
        label: 'Done',
        description: `${fresh.description}${sig}\nMember account: ${short(mine)}. Open the Turn app for reminders, auto-pay and reputation.`,
      } satisfies CompletedAction)
    }

    const { ixs, message } = await transactionFor(view, account, action, url)
    const transaction = await buildUnsignedTx(account, ixs)
    return reply({
      type: 'transaction',
      transaction,
      message,
      links: { next: { type: 'post', href: link(view.address, 'done') } },
    } satisfies ActionPostResponse)
  } catch (e) {
    if (e instanceof UserError) return fail(e.message)
    console.error(e)
    return fail(explainTxError(e), 500)
  }
})
