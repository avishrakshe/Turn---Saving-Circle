import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { FilmDamage, Grain, LogoRing, Vignette } from './fx'
import { C, mono, sans, serif } from './theme'

const ease = Easing.bezier(0.2, 0.7, 0.2, 1)
const fadeUp = (f: number, start: number, d = 18) => ({
  opacity: interpolate(f, [start, start + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  transform: `translateY(${interpolate(f, [start, start + d], [30, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease })}px)`,
})

// ───────────────────────── 1 · HOOK (archival) ─────────────────────────
/** Family around a table, seen from above, in an old photograph: everyone adds to the tin, one person takes it. */
/** takeAt: frame where the voice says "One of them takes the whole pot". */
export function Hook({ takeAt }: { takeAt: number }) {
  const f = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const zoom = interpolate(f, [0, durationInFrames], [1.04, 1.18])
  const people = 6
  const cx = 960, cy = 560, R = 300
  const takePhase = interpolate(f, [takeAt, takeAt + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease })
  return (
    <AbsoluteFill style={{ background: '#1B140D' }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, filter: 'sepia(0.9) contrast(1.15) brightness(0.92)' }}>
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 52%, #8A6A44 0%, #4B3825 55%, #21180F 100%)' }} />
        <svg width="1920" height="1080" style={{ position: 'absolute', left: 0, top: 0 }}>
          {/* wooden table */}
          <circle cx={cx} cy={cy} r={R + 40} fill="#6B4E2E" />
          {Array.from({ length: 14 }, (_, i) => (
            <path key={i} d={`M ${cx - R - 40} ${cy - R + i * 48} Q ${cx} ${cy - R + i * 48 + 14} ${cx + R + 40} ${cy - R + i * 48}`} stroke="#5A4026" strokeWidth={2} fill="none" opacity={0.6} />
          ))}
          {/* tin */}
          <ellipse cx={cx} cy={cy + 8} rx={86} ry={78} fill="#3E3326" />
          <ellipse cx={cx} cy={cy} rx={82} ry={74} fill="#9C8A6A" stroke="#584A35" strokeWidth={6} />
          <ellipse cx={cx} cy={cy} rx={60} ry={54} fill="#7C6B4F" />
          {/* people: shoulders + arms reaching in */}
          {Array.from({ length: people }, (_, i) => {
            const a = (i / people) * Math.PI * 2 - Math.PI / 2
            const px = cx + Math.cos(a) * (R + 150), py = cy + Math.sin(a) * (R + 150)
            const reach = interpolate((f - i * 9) % 75, [0, 30, 55], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
            const hx = cx + Math.cos(a) * (R - 60 - reach * 120), hy = cy + Math.sin(a) * (R - 60 - reach * 120)
            const isTaker = i === 2
            const tx = isTaker ? cx + (hx - cx) * (1 - takePhase * 0.9) : hx
            const ty = isTaker ? cy + (hy - cy) * (1 - takePhase * 0.9) : hy
            return (
              <g key={i}>
                <line x1={px} y1={py} x2={tx} y2={ty} stroke="#3A2B1C" strokeWidth={46} strokeLinecap="round" />
                <circle cx={tx} cy={ty} r={30} fill="#A9805A" />
                {/* note/coin in hand */}
                {reach > 0.3 && takePhase === 0 ? <rect x={tx - 24} y={ty - 14} width={48} height={28} rx={4} fill="#D9C89E" opacity={reach} /> : null}
                <circle cx={px} cy={py} r={120} fill="#2E2217" />
              </g>
            )
          })}
          {/* the pot leaving with the taker */}
          {takePhase > 0 ? (
            <g opacity={takePhase}>
              {Array.from({ length: 5 }, (_, k) => (
                <rect key={k} x={cx + Math.cos(-Math.PI / 2 + (2 / people) * Math.PI * 2) * takePhase * 210 - 34 + k * 3} y={cy + Math.sin(-Math.PI / 2 + (2 / people) * Math.PI * 2) * takePhase * 210 - 20 - k * 6} width={68} height={40} rx={5} fill="#E3D3A8" stroke="#8C7A55" />
              ))}
            </g>
          ) : null}
        </svg>
      </AbsoluteFill>
      <FilmDamage />
      <Grain opacity={0.32} />
      <Vignette strength={0.8} />
      <div style={{ position: 'absolute', left: 120, bottom: 110, fontFamily: mono, color: '#E8D9B5', fontSize: 30, letterSpacing: 4, opacity: interpolate(f, [10, 30], [0, 0.9], { extrapolateRight: 'clamp' }) }}>
        NAIROBI · 1994
      </div>
    </AbsoluteFill>
  )
}

// ───────────────────────── 2 · NAMES ─────────────────────────
const NAMES = [
  ['chama', 'Kenya'], ['tanda', 'Mexico'], ['committee', 'India'], ['susu', 'Ghana'], ['hui', 'China'], ['paluwagan', 'Philippines'],
  ['stokvel', 'South Africa'], ['tontine', 'Senegal'], ['equb', 'Ethiopia'], ['arisan', 'Indonesia'], ['partner', 'Jamaica'], ['gye', 'Korea'],
]
/** `at` = frames where the voice says chama, tanda, committee; then the rest speed-ramp until `outro`. */
export function Names({ at, outro }: { at: [number, number, number]; outro: number }) {
  const f = useCurrentFrame()
  let idx = 0
  if (f >= at[1]) idx = 1
  if (f >= at[2]) idx = 2
  // speed ramp: after "committee", the remaining names accelerate (frames per name shrink)
  let t = at[2] + 24
  for (let i = 3; i < NAMES.length; i++) {
    if (f >= t) idx = i
    t += Math.max(4, 11 - i)
  }
  const [name, place] = NAMES[Math.min(idx, NAMES.length - 1)]
  const last = f >= outro
  const durationInFrames = outro + 70
  return (
    <AbsoluteFill style={{ background: '#1B140D', alignItems: 'center', justifyContent: 'center' }}>
      <AbsoluteFill style={{ filter: 'sepia(0.6)', background: 'radial-gradient(ellipse at center, #3B2C1C, #120D08)' }} />
      {!last ? (
        <div style={{ textAlign: 'center', position: 'relative' }}>
          <div key={name} style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 210, color: '#F1E4C6', lineHeight: 1 }}>{name}</div>
          <div style={{ fontFamily: mono, fontSize: 30, color: C.sepiaLight, letterSpacing: 8, marginTop: 24 }}>{place.toUpperCase()}</div>
        </div>
      ) : (
        <div style={{ textAlign: 'center', position: 'relative', ...fadeUp(f, durationInFrames - 70) }}>
          <div style={{ fontFamily: serif, fontSize: 150, color: '#F1E4C6', lineHeight: 1 }}>Hundreds of millions</div>
          <div style={{ fontFamily: sans, fontSize: 40, color: C.sepiaLight, marginTop: 24 }}>save this way. Zero interest.</div>
        </div>
      )}
      <FilmDamage />
      <Grain opacity={0.28} />
      <Vignette strength={0.75} />
    </AbsoluteFill>
  )
}

// ───────────────────────── 3 · PROBLEM ─────────────────────────
const CITIES = [
  { name: 'London', cur: 'GBP £', x: 870, y: 330 },
  { name: 'Dubai', cur: 'AED د.إ', x: 1230, y: 520 },
  { name: 'Nairobi', cur: 'KES KSh', x: 1080, y: 720 },
]
/** cityAt: frames where the voice says Nairobi, London, Dubai. cashAt: "one person holding…". dieAt: "That's how circles die." */
export function Problem({ cityAt, cashAt, dieAt }: { cityAt: [number, number, number]; cashAt: number; dieAt: number }) {
  const f = useCurrentFrame()
  const order = [1, 2, 0] // CITIES = London, Dubai, Nairobi; spoken order = Nairobi, London, Dubai
  const appear = (i: number) => cityAt[order.indexOf(i)]
  const lines = interpolate(f, [cityAt[2] + 6, cityAt[2] + 40], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease })
  const breakP = interpolate(f, [dieAt, dieAt + 20], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const durationInFrames = cashAt + 120
  return (
    <AbsoluteFill style={{ background: C.dark }}>
      {/* dotted world grid */}
      <svg width="1920" height="1080" style={{ position: 'absolute' }}>
        {Array.from({ length: 34 }, (_, r) =>
          Array.from({ length: 60 }, (_, c) => <circle key={`${r}-${c}`} cx={60 + c * 31} cy={40 + r * 30} r={1.6} fill="#2C2B28" />),
        )}
        {CITIES.map((a, i) =>
          CITIES.slice(i + 1).map((b) => (
            <line key={a.name + b.name} x1={a.x} y1={a.y} x2={a.x + (b.x - a.x) * lines} y2={a.y + (b.y - a.y) * lines} stroke={C.sun} strokeWidth={2} strokeDasharray="8 10" opacity={0.7 * (1 - breakP)} />
          )),
        )}
        {CITIES.map((c, i) => {
          const s = spring({ frame: f - appear(i), fps: 30, config: { damping: 12 } })
          return (
            <g key={c.name} transform={`translate(${c.x} ${c.y}) scale(${s})`}>
              <circle r={26} fill={C.sun} opacity={0.18} />
              <circle r={10} fill={C.sun} />
            </g>
          )
        })}
      </svg>
      {CITIES.map((c, i) => (
        <div key={c.name} style={{ position: 'absolute', left: c.x + 30, top: c.y - 26, ...fadeUp(f, appear(i), 10) }}>
          <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 34, color: '#F4F1EA' }}>{c.name}</div>
          <div style={{ fontFamily: mono, fontSize: 22, color: '#A7A196' }}>{c.cur}</div>
        </div>
      ))}
      <div style={{ position: 'absolute', left: 120, top: 120, width: 640 }}>
        <div style={{ fontFamily: serif, fontSize: 86, lineHeight: 1, color: '#F4F1EA', ...fadeUp(f, 0) }}>One family.</div>
        <div style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 86, lineHeight: 1.05, color: C.sun, ...fadeUp(f, 14) }}>Three countries.</div>
      </div>
      <div style={{ position: 'absolute', left: 120, bottom: 130, ...fadeUp(f, Math.min(cashAt, durationInFrames)) }}>
        <div style={{ fontFamily: sans, fontSize: 44, color: '#F4F1EA' }}>
          …and one person holding <span style={{ color: '#F39088', textDecoration: breakP > 0.5 ? 'line-through' : 'none' }}>everyone's cash.</span>
        </div>
      </div>
      <Grain opacity={0.08} />
    </AbsoluteFill>
  )
}

// ───────────────────────── 4 · PROMISE ─────────────────────────
export function Promise() {
  const f = useCurrentFrame()
  const reveal = interpolate(f, [0, 40], [0, 1], { extrapolateRight: 'clamp', easing: ease })
  const spin = interpolate(f, [0, 300], [0, 60])
  return (
    <AbsoluteFill style={{ background: C.paper, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ transform: `rotate(${spin}deg)` }}>
        <LogoRing size={300} reveal={reveal} />
      </div>
      <div style={{ fontFamily: serif, fontSize: 150, color: C.ink, lineHeight: 1, marginTop: 10, ...fadeUp(f, 30) }}>Turn</div>
      <div style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 64, color: C.green, ...fadeUp(f, 50) }}>Save together, take turns.</div>
      <div style={{ display: 'flex', gap: 14, marginTop: 30, ...fadeUp(f, 70) }}>
        {['Family', 'Friends', 'Coworkers', 'Communities worldwide'].map((t) => (
          <div key={t} style={{ fontFamily: sans, fontSize: 26, color: C.green, background: C.greenSoft, borderRadius: 999, padding: '10px 22px' }}>{t}</div>
        ))}
      </div>
      <div style={{ fontFamily: sans, fontSize: 30, color: C.muted, marginTop: 26, ...fadeUp(f, 110) }}>A Solana program holds the pot. Not a person.</div>
    </AbsoluteFill>
  )
}

// ───────────────────────── 5 · APP (phone footage with speed ramps) ─────────────────────────
export type Shot = { src: string; kind: 'video' | 'image'; frames: number; rate?: number; from?: number; label?: string }
function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ width: 470, height: 1010, borderRadius: 64, background: '#0D0D0C', padding: 14, boxShadow: '0 60px 120px -40px rgba(0,0,0,0.55)' }}>
      <div style={{ width: '100%', height: '100%', borderRadius: 52, overflow: 'hidden', background: C.paper, position: 'relative' }}>
        {children}
        <StatusBar />
      </div>
    </div>
  )
}

/** Clean, generic status bar drawn over the captures (the real one, with personal notification icons, is painted out). */
function StatusBar() {
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 50, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 34px 0', pointerEvents: 'none' }}>
      <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 17, color: C.ink }}>9:41</div>
      <div style={{ width: 26, height: 26, borderRadius: 13, background: '#0D0D0C', marginLeft: 34 }} />
      <svg width="74" height="16" viewBox="0 0 74 16">
        {[4, 7, 10, 13].map((h, i) => <rect key={i} x={i * 5} y={14 - h} width={3.4} height={h} rx={1} fill={C.ink} />)}
        <path d="M32 6.5a10 10 0 0 1 14 0M34.6 9.2a6.3 6.3 0 0 1 8.8 0M37.4 12a2.4 2.4 0 0 1 3.2 0" stroke={C.ink} strokeWidth={1.8} fill="none" strokeLinecap="round" />
        <rect x={52} y={3} width={19} height={10} rx={2.5} fill="none" stroke={C.ink} strokeWidth={1.4} />
        <rect x={54} y={5} width={14} height={6} rx={1.2} fill={C.ink} />
        <rect x={72} y={6} width={1.6} height={4} rx={0.8} fill={C.ink} />
      </svg>
    </div>
  )
}
export function AppDemo({ shots, callouts }: { shots: Shot[]; callouts: { at: number; text: string }[] }) {
  const f = useCurrentFrame()
  let start = 0
  const seqs = shots.map((s) => {
    const el = { s, start }
    start += s.frames
    return el
  })
  const cur = seqs.filter((x) => f >= x.start).pop()
  const fast = (cur?.s.rate ?? 1) > 1.4
  const callout = callouts.filter((c) => f >= c.at).pop()
  return (
    <AbsoluteFill style={{ background: C.paper2 }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 30% 50%, ${C.greenSoft}, ${C.paper2} 60%)` }} />
      <div style={{ position: 'absolute', left: 240, top: 35, transform: `scale(${fast ? 1.02 : 1})`, filter: fast ? 'blur(0.6px)' : 'none' }}>
        <Phone>
          {seqs.map(({ s, start: st }, i) => (
            <Sequence key={i} from={st} durationInFrames={s.frames}>
              {s.kind === 'video' ? (
                <OffthreadVideo src={staticFile(s.src)} startFrom={s.from ?? 0} playbackRate={s.rate ?? 1} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <ImgPan src={s.src} frames={s.frames} />
              )}
            </Sequence>
          ))}
        </Phone>
      </div>
      {fast ? (
        <div style={{ position: 'absolute', left: 300, top: 70, fontFamily: mono, fontSize: 26, color: C.ink, background: C.sun, padding: '6px 14px', borderRadius: 999 }}>{(cur?.s.rate ?? 1).toFixed(0)}× ▸▸</div>
      ) : null}
      <div style={{ position: 'absolute', left: 860, top: 300, width: 900 }}>
        {callout ? (
          <div key={callout.text} style={{ ...fadeUp(f, callout.at, 14) }}>
            <div style={{ fontFamily: serif, fontSize: 78, lineHeight: 1.05, color: C.ink }}>{callout.text}</div>
          </div>
        ) : null}
        {cur?.s.label ? <div style={{ fontFamily: mono, fontSize: 24, color: C.green, marginTop: 30 }}>● {cur.s.label}</div> : null}
      </div>
    </AbsoluteFill>
  )
}
/** A full-screen phone capture shown 1:1 (same aspect as the frame: no zoom, no crop), with a short cross-fade in. */
function ImgPan({ src }: { src: string; frames: number }) {
  const f = useCurrentFrame()
  const o = interpolate(f, [0, 6], [0, 1], { extrapolateRight: 'clamp' })
  return <Img src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'fill', opacity: o }} />
}

// ───────────────────────── 6 · CODE ─────────────────────────
const KW = /\b(pub|fn|let|mut|if|require|return|const|async|await|import|from|export|function|new|type|for|of|in|true|false|Ok|Err)\b/g
function highlight(line: string) {
  const parts: { t: string; c: string }[] = []
  const re = /(\/\/.*$)|("[^"]*"|'[^']*'|`[^`]*`)|(\b\d[\d_]*\b)|(\b[A-Z][A-Za-z]+\b)|(\b[a-z_]+(?=\())|([A-Za-z_]+!)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push({ t: line.slice(last, m.index), c: '' })
    const c = m[1] ? '#7A776F' : m[2] ? '#9FD18B' : m[3] ? '#F2A93B' : m[4] ? '#7FC2A9' : m[5] ? '#E9D6A4' : '#F39088'
    parts.push({ t: m[0], c })
    last = m.index + m[0].length
  }
  if (last < line.length) parts.push({ t: line.slice(last), c: '' })
  return parts.map((p, i) =>
    p.c ? (
      <span key={i} style={{ color: p.c }}>{p.t}</span>
    ) : (
      <span key={i}>{p.t.split(KW).map((x, j) => (KW.test(x) ? <span key={j} style={{ color: '#C792EA' }}>{x}</span> : x))}</span>
    ),
  )
}
export function Code({ file, lines, focus, title, subtitle }: { file: string; lines: string[]; focus: { at: number; from: number; to: number }[]; title: string; subtitle: string }) {
  const f = useCurrentFrame()
  const cur = focus.filter((x) => f >= x.at).pop()
  const LH = 44
  const top = cur ? interpolate(f, [cur.at, cur.at + 12], [focus[Math.max(0, focus.indexOf(cur) - 1)].from, cur.from], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease }) : 0
  const h = cur ? cur.to - cur.from + 1 : 0
  return (
    <AbsoluteFill style={{ background: C.dark, padding: 80, flexDirection: 'row', gap: 60 }}>
      <div style={{ width: 520, paddingTop: 60 }}>
        <div style={{ fontFamily: mono, fontSize: 22, color: C.sun, letterSpacing: 3, ...fadeUp(f, 0) }}>UNDER THE HOOD</div>
        <div style={{ fontFamily: serif, fontSize: 76, lineHeight: 1.02, color: '#F4F1EA', marginTop: 18, ...fadeUp(f, 8) }}>{title}</div>
        <div style={{ fontFamily: sans, fontSize: 28, lineHeight: 1.45, color: '#A7A196', marginTop: 24, ...fadeUp(f, 20) }}>{subtitle}</div>
      </div>
      <div style={{ flex: 1, background: '#1A1A18', borderRadius: 24, border: '1px solid #2E2D2A', overflow: 'hidden', ...fadeUp(f, 4, 22) }}>
        <div style={{ height: 56, display: 'flex', alignItems: 'center', gap: 10, padding: '0 22px', borderBottom: '1px solid #2E2D2A' }}>
          {['#F39088', '#F2A93B', '#7FC2A9'].map((c) => <div key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c }} />)}
          <div style={{ fontFamily: mono, fontSize: 20, color: '#A7A196', marginLeft: 16 }}>{file}</div>
        </div>
        <div style={{ position: 'relative', padding: '22px 0' }}>
          {cur ? <div style={{ position: 'absolute', left: 0, right: 0, top: 22 + top * LH, height: h * LH, background: 'rgba(242,169,59,0.12)', borderLeft: `4px solid ${C.sun}` }} /> : null}
          {lines.map((l, i) => {
            const vis = interpolate(f, [6 + i * 2, 14 + i * 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
            const dim = cur && (i < cur.from || i > cur.to) ? 0.42 : 1
            return (
              <div key={i} style={{ display: 'flex', fontFamily: mono, fontSize: 25, lineHeight: `${LH}px`, color: '#E6E1D6', opacity: vis * dim, whiteSpace: 'pre' }}>
                <span style={{ width: 70, textAlign: 'right', paddingRight: 24, color: '#5B5952' }}>{i + 1}</span>
                <span>{highlight(l)}</span>
              </div>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}

// ───────────────────────── 7 · STACK chips (overlay) ─────────────────────────
export function Stack() {
  const f = useCurrentFrame()
  const chips = ['Anchor', '@solana/kit', 'Codama', 'SPL Token', 'SPL Memo', 'Compute Budget', 'Solana Pay', 'Solana Actions', 'Mobile Wallet Adapter', 'Seeker', 'LiteSVM']
  return (
    <div style={{ position: 'absolute', left: 80, right: 80, bottom: 60, display: 'flex', flexWrap: 'wrap', gap: 14 }}>
      {chips.map((c, i) => {
        const s = spring({ frame: f - i * 4, fps: 30, config: { damping: 14 } })
        return (
          <div key={c} style={{ transform: `scale(${s})`, fontFamily: sans, fontSize: 24, color: '#F4F1EA', border: '1px solid #3A3934', background: '#1C1C1A', borderRadius: 999, padding: '10px 20px' }}>{c}</div>
        )
      })}
    </div>
  )
}

// ───────────────────────── 8 · CLOSE ─────────────────────────
export function Close() {
  const f = useCurrentFrame()
  const reveal = interpolate(f, [0, 30], [0, 1], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ background: C.paper, alignItems: 'center', justifyContent: 'center' }}>
      <LogoRing size={200} reveal={reveal} turn={Math.floor(f / 18) % 6} />
      <div style={{ fontFamily: serif, fontSize: 120, color: C.ink, lineHeight: 1, ...fadeUp(f, 14) }}>Turn</div>
      <div style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 58, color: C.green, ...fadeUp(f, 28) }}>Save together. Take turns. With anyone, anywhere.</div>
      <div style={{ display: 'flex', gap: 18, marginTop: 50, ...fadeUp(f, 50) }}>
        {['turn-savings-circle.vercel.app', 'Live on Solana devnet', 'Open source'].map((t) => (
          <div key={t} style={{ fontFamily: sans, fontSize: 26, color: C.ink, border: `1px solid rgba(21,21,21,0.2)`, borderRadius: 999, padding: '12px 24px' }}>{t}</div>
        ))}
      </div>
      <div style={{ fontFamily: mono, fontSize: 20, color: C.muted, marginTop: 34, ...fadeUp(f, 70) }}>Program CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L</div>
    </AbsoluteFill>
  )
}
