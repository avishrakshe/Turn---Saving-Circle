import { getAudioDurationInSeconds } from '@remotion/media-utils'
import { AbsoluteFill, Audio, CalculateMetadataFunction, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion'
import { Ramp } from './fx'
import { AppDemo, Close, Code, Hook, Names, Problem, Promise, Stack, type Shot } from './scenes'
import { FPS } from './theme'

const IDS = ['hook', 'names', 'problem', 'promise', 'app', 'run', 'code1', 'code2', 'close'] as const
type Id = (typeof IDS)[number]
export type Props = { frames: Record<Id, number> }

const LEAD = 8 // frames of picture before the voice starts in each scene
const TAIL = 16 // breathing room after the line

export const calculateMetadata: CalculateMetadataFunction<Props> = async () => {
  const frames = {} as Record<Id, number>
  for (const id of IDS) frames[id] = Math.ceil((await getAudioDurationInSeconds(staticFile(`vo/${id}.mp3`))) * FPS) + LEAD + TAIL
  return { durationInFrames: Object.values(frames).reduce((a, b) => a + b, 0), props: { frames } }
}

// Real app footage / captures from the phone (public/shots, public/footage). rate > 1 = speed ramp.
const APP_SHOTS = (n: number): Shot[] => [
  { src: 'shots/home.png', kind: 'image', frames: Math.round(n * 0.3), label: 'Home · balance in your currency' },
  { src: 'shots/circle.png', kind: 'image', frames: Math.round(n * 0.25), label: 'Circle · the ring of members' },
  { src: 'shots/confirm.png', kind: 'image', frames: Math.round(n * 0.25), label: 'Check before you sign' },
  { src: 'shots/familypay.png', kind: 'image', frames: n - Math.round(n * 0.3) - 2 * Math.round(n * 0.25), label: 'Family can pay · Solana Pay' },
]
const RUN_SHOTS = (n: number): Shot[] => [
  { src: 'shots/run.png', kind: 'image', frames: Math.round(n * 0.55), label: 'Run the circle · permissionless' },
  { src: 'shots/explorer.png', kind: 'image', frames: n - Math.round(n * 0.55), label: 'Confirmed on Solana devnet' },
]

const RUST = [
  'pub fn slash(ctx: Context<Slash>) -> Result<()> {',
  '    let now = Clock::get()?.unix_timestamp;',
  '    require!(now > grace_end, TurnError::GraceNotOver);',
  '    require!(m.received, TurnError::NotDefaulted);',
  '',
  '    // walked away after taking the pot:',
  '    let seized = add(m.collateral, m.held_back)?;',
  '    m.collateral = 0;',
  '    m.held_back = 0;',
  '    rep.defaults = rep.defaults.saturating_add(1);',
  '    // the reserve covers the rest of the round',
  '    mark_round_satisfied(c, m, false)?;',
  '}',
  '',
  '// create_circle: refuse circles that cannot survive it',
  'require!(secured * n >= BPS * n.saturating_sub(2), InvalidParams);',
]
const TS = [
  '// auto-pay: SPL approve to the circle PDA, capped',
  'getApproveInstruction({ source: myUsdc, delegate: circle,',
  '  owner: me, amount: contribution * rounds })',
  '',
  '// family abroad pays your share (Solana Pay / Blink)',
  'getTransferCheckedInstruction({ source, destination, amount })',
  'getCollectInstruction({ caller: sender, circle, member })',
  '',
  '// every transaction: simulate, size, then the wallet signs',
  'const ixs = await withComputeBudget(rpc, me, instructions)',
  'const signed = await wallet.signTransactions(compile(ixs))',
  'await rpc.sendTransaction(encode(signed)).send()',
]

export function TurnDemo({ frames }: Props) {
  let at = 0
  const start = {} as Record<Id, number>
  for (const id of IDS) {
    start[id] = at
    at += frames[id]
  }
  const scene = (id: Id, el: React.ReactNode, ramp = true) => (
    <Sequence key={id} from={start[id]} durationInFrames={frames[id]} name={id}>
      {ramp ? <Ramp durationInFrames={frames[id]}>{el}</Ramp> : el}
      <Sequence from={LEAD}>
        <Audio src={staticFile(`vo/${id}.mp3`)} />
      </Sequence>
    </Sequence>
  )
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {scene('hook', <Hook />, false)}
      {scene('names', <Names />)}
      {scene('problem', <Problem />)}
      {scene('promise', <Promise />)}
      {scene('app', <AppDemo shots={APP_SHOTS(frames.app)} callouts={[{ at: 0, text: 'Join with a QR code.' }, { at: Math.round(frames.app * 0.3), text: 'Your currency. Your language.' }, { at: Math.round(frames.app * 0.55), text: 'Your phone only signs.' }]} />)}
      {scene('run', <AppDemo shots={RUN_SHOTS(frames.run)} callouts={[{ at: 0, text: 'Anyone can run the circle.' }, { at: Math.round(frames.run * 0.55), text: 'No organiser. Just Solana.' }]} />)}
      {scene(
        'code1',
        <Code
          file="program/programs/turn/src/lib.rs"
          lines={RUST}
          title="Walk away? Everyone else still gets paid."
          subtitle="Collateral and held-back payouts are seized, a shared reserve covers the gap, and the default is written to on-chain reputation."
          focus={[{ at: 20, from: 0, to: 3 }, { at: Math.round(frames.code1 * 0.32), from: 5, to: 9 }, { at: Math.round(frames.code1 * 0.6), from: 10, to: 11 }, { at: Math.round(frames.code1 * 0.78), from: 14, to: 15 }]}
        />,
      )}
      {scene(
        'code2',
        <AbsoluteFill>
          <Code
            file="app/src · supabase/functions/actions"
            lines={TS}
            title="Built with Solana, end to end."
            subtitle="SPL Token delegation for capped auto-pay, Solana Pay and Actions for family payments, compute-budget simulation before every signature."
            focus={[{ at: 20, from: 0, to: 2 }, { at: Math.round(frames.code2 * 0.33), from: 4, to: 6 }, { at: Math.round(frames.code2 * 0.62), from: 8, to: 11 }]}
          />
          <Sequence from={Math.round(frames.code2 * 0.7)}>
            <Stack />
          </Sequence>
        </AbsoluteFill>,
      )}
      {scene('close', <Close />, false)}
      <MusicBed total={at} />
    </AbsoluteFill>
  )
}

/** Soft ambient bed under the voice (generated, royalty-free), ducked low and faded at both ends. */
function MusicBed({ total }: { total: number }) {
  const f = useCurrentFrame()
  void f
  return <Audio src={staticFile('music/bed.mp3')} volume={(fr) => interpolate(fr, [0, 45, total - 60, total], [0, 0.16, 0.16, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
}
