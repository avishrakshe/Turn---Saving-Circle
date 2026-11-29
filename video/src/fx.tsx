// Shared effects: film grain, vignette, speed-ramp whip transition, logo ring.
import { AbsoluteFill, interpolate, random, useCurrentFrame, Easing } from 'remotion'
import { C } from './theme'

/** Animated film grain (SVG turbulence with a new seed every frame). */
export function Grain({ opacity = 0.18 }: { opacity?: number }) {
  const f = useCurrentFrame()
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay', opacity }}>
      <svg width="100%" height="100%">
        <filter id={`g${f % 6}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 60} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#g${f % 6})`} />
      </svg>
    </AbsoluteFill>
  )
}

export function Vignette({ strength = 0.65 }: { strength?: number }) {
  return <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength}) 100%)` }} />
}

/** Old-film flicker + random dust specks and a vertical scratch. */
export function FilmDamage() {
  const f = useCurrentFrame()
  const flicker = 0.06 * (random(`fl${f}`) - 0.5)
  const scratchX = 200 + random(`sx${Math.floor(f / 8)}`) * 1500
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: `rgba(255,235,200,${0.04 + flicker})` }} />
      {random(`sc${Math.floor(f / 8)}`) > 0.55 ? <div style={{ position: 'absolute', left: scratchX, top: 0, width: 1.5, height: '100%', background: 'rgba(255,245,220,0.35)' }} /> : null}
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: random(`dx${f}-${i}`) * 1920,
            top: random(`dy${f}-${i}`) * 1080,
            width: 2 + random(`ds${f}-${i}`) * 4,
            height: 2 + random(`dh${f}-${i}`) * 4,
            borderRadius: 9,
            background: 'rgba(20,14,8,0.55)',
          }}
        />
      ))}
    </AbsoluteFill>
  )
}

/**
 * Speed ramp in/out: the first and last `len` frames of a scene zoom and blur like a whip pan,
 * so cuts feel like a ramp up to speed and back down.
 */
export function Ramp({ children, durationInFrames, len = 9 }: { children: React.ReactNode; durationInFrames: number; len?: number }) {
  const f = useCurrentFrame()
  const inP = interpolate(f, [0, len], [1, 0], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const outP = interpolate(f, [durationInFrames - len, durationInFrames], [0, 1], { extrapolateLeft: 'clamp', easing: Easing.in(Easing.cubic) })
  const p = Math.max(inP, outP)
  // Zoom-blur only (no sideways slide), and always scaled past the blur radius so the frame stays full:
  // the blurred edges fall outside the picture instead of showing the black canvas behind it.
  const blur = p * 12
  const cover = 1 + (blur * 3) / 1080
  return (
    <AbsoluteFill style={{ transform: `scale(${cover + p * 0.16})`, filter: p > 0 ? `blur(${blur}px)` : undefined }}>
      {children}
    </AbsoluteFill>
  )
}

/** The Turn mark: members on a ring, one highlighted. `reveal` 0..1 pops the dots in. */
export function LogoRing({ size = 220, reveal = 1, turn = 1, n = 6, track = C.ring, dot = C.green, sun = C.sun }: { size?: number; reveal?: number; turn?: number; n?: number; track?: string; dot?: string; sun?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="18" fill="none" stroke={track} strokeWidth="2.6" strokeDasharray={`${113 * Math.min(1, reveal * 1.4)} 200`} transform="rotate(-90 32 32)" />
      {Array.from({ length: n }, (_, i) => {
        const a = ((i * 360) / n - 90) * (Math.PI / 180)
        const s = Math.max(0, Math.min(1, reveal * n - i * 0.7))
        return <circle key={i} cx={32 + Math.cos(a) * 18} cy={32 + Math.sin(a) * 18} r={5.6 * s} fill={i === turn ? sun : dot} />
      })}
    </svg>
  )
}
