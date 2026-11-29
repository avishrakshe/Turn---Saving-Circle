import { getAudioDurationInSeconds } from '@remotion/media-utils'
import { AbsoluteFill, Audio, CalculateMetadataFunction, interpolate, Sequence, staticFile } from 'remotion'
import CUES from './cues.json'
import { Ramp } from './fx'
import { AppDemo, Close, Code, Hook, Names, Problem, Promise, Stack, type Shot } from './scenes'
import { FPS } from './theme'

const IDS = ['hook', 'names', 'problem', 'promise', 'app', 'run', 'code1', 'code2', 'close'] as const
type Id = (typeof IDS)[number]
export type Props = { frames: Record<Id, number> }

const LEAD = 3 // frames of picture before the voice starts in a scene
const TAIL = 6 // frames after the line ends before the next scene

/** Frame (scene-local) where sentence `i` of scene `id` starts, plus an optional offset in seconds into it. */
const cue = (id: Id, i: number, plus = 0) => {
  const list = (CUES as Record<string, { start: number }[]>)[id]
  return LEAD + Math.round((list[Math.min(i, list.length - 1)].start + plus) * FPS)
}

export const calculateMetadata: CalculateMetadataFunction<Props> = async () => {
  const frames = {} as Record<Id, number>
  for (const id of IDS) frames[id] = Math.ceil((await getAudioDurationInSeconds(staticFile(`vo/${id}.mp3`))) * FPS) + LEAD + TAIL
  return { durationInFrames: Object.values(frames).reduce((a, b) => a + b, 0), props: { frames } }
}

/** Phone shots cut exactly on sentence starts. */
const shotsAt = (n: number, list: { src: string; at: number; label: string }[]): Shot[] =>
  list.map((s, i) => ({ src: s.src, kind: 'image', frames: (i + 1 < list.length ? list[i + 1].at : n) - s.at, label: s.label }))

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
      {ramp ? <Ramp durationInFrames={frames[id]} len={7}>{el}</Ramp> : el}
      <Sequence from={LEAD}>
        <Audio src={staticFile(`vo/${id}.mp3`)} />
      </Sequence>
    </Sequence>
  )
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {scene('hook', <Hook takeAt={cue('hook', 2)} />, false)}
      {scene('names', <Names at={[cue('names', 0), cue('names', 1), cue('names', 2)]} outro={cue('names', 3)} />)}
      {scene('problem', <Problem cityAt={[cue('problem', 1), cue('problem', 2), cue('problem', 3)]} cashAt={cue('problem', 4, 2.3)} dieAt={cue('problem', 5)} />)}
      {scene('promise', <Promise />)}
      {scene(
        'app',
        <AppDemo
          shots={shotsAt(frames.app, [
            { src: 'shots/home.png', at: 0, label: 'Home · your balance and what is due' },
            { src: 'shots/circle.png', at: cue('app', 1), label: 'Circle · whose turn it is, in orange' },
            { src: 'shots/run.png', at: cue('app', 2), label: 'Check before you sign' },
          ])}
          callouts={[
            { at: cue('app', 0), text: 'Create or join with a QR code.' },
            { at: cue('app', 1), text: 'USDC in, your currency on screen.' },
            { at: cue('app', 2), text: 'See where the money goes.' },
            { at: cue('app', 3), text: 'Your phone only signs.' },
          ]}
        />,
      )}
      {scene(
        'run',
        <AppDemo
          shots={shotsAt(frames.run, [
            { src: 'shots/run.png', at: 0, label: 'Run the circle · permissionless' },
            { src: 'shots/members.png', at: cue('run', 2), label: 'Every step is a devnet transaction' },
          ])}
          callouts={[
            { at: cue('run', 0), text: 'Anyone can run the circle.' },
            { at: cue('run', 1), text: 'No organiser.' },
            { at: cue('run', 2), text: 'The program pays whoever’s turn it is.' },
          ]}
        />,
      )}
      {scene(
        'code1',
        <Code
          file="program/programs/turn/src/lib.rs"
          lines={RUST}
          title="Walk away? Everyone else still gets paid."
          subtitle="Collateral and held-back payouts are seized, a shared reserve covers the gap, and the default is written to on-chain reputation."
          focus={[
            { at: cue('code1', 0), from: 0, to: 3 },
            { at: cue('code1', 1, 1.6), from: 5, to: 9 },
            { at: cue('code1', 1, 5.4), from: 10, to: 11 },
            { at: cue('code1', 3), from: 14, to: 15 },
          ]}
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
            focus={[
              { at: cue('code2', 0), from: 0, to: 2 },
              { at: cue('code2', 1), from: 4, to: 6 },
              { at: cue('code2', 2), from: 8, to: 11 },
            ]}
          />
          <Sequence from={cue('code2', 2)}>
            <Stack />
          </Sequence>
        </AbsoluteFill>,
      )}
      {scene('close', <Close />, false)}
      <Audio src={staticFile('music/bed.mp3')} volume={(fr) => interpolate(fr, [0, 30, at - 45, at], [0, 0.14, 0.14, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  )
}
