import { View } from 'react-native'
import Svg, { Circle as SvgCircle } from 'react-native-svg'
import { T } from '@/components/ui'
import { AVATARS, fonts, usePalette } from '@/lib/theme'

export type RingMember = { label: string; state: 'paid' | 'unpaid' | 'covered' | 'defaulted' | 'empty'; current?: boolean; me?: boolean }

/**
 * The circle in the logo's language: members sit on a ring in payout order. The member whose turn it is glows sun
 * orange; a green check-ring means paid this round; empty seats are outlined. The pot sits in the middle.
 */
export function CircleRing({ members, centerLabel, centerValue, centerNote, size = 300 }: { members: RingMember[]; centerLabel: string; centerValue: string; centerNote?: string; size?: number }) {
  const p = usePalette()
  const n = Math.max(members.length, 1)
  const r = size / 2 - 32
  const c = size / 2
  const ringColor = (m: RingMember) =>
    m.current ? p.sun : m.state === 'paid' ? p.green : m.state === 'defaulted' ? p.danger : m.state === 'covered' ? p.warning : m.state === 'empty' ? p.ringTrack : p.lineStrong
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }} accessibilityLabel={`${centerLabel} ${centerValue}`}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <SvgCircle cx={c} cy={c} r={r} stroke={p.ringTrack} strokeWidth={6} fill="none" />
        {members.map((m, i) => {
          const a = (2 * Math.PI * i) / n - Math.PI / 2
          const x = c + r * Math.cos(a)
          const y = c + r * Math.sin(a)
          const s = m.current ? 27 : 22
          return (
            <SvgCircle
              key={i}
              cx={x}
              cy={y}
              r={s}
              fill={m.state === 'empty' ? p.paper : m.current ? p.sun : AVATARS[i % AVATARS.length]}
              stroke={ringColor(m)}
              strokeWidth={m.state === 'empty' ? 2 : 3}
              strokeDasharray={m.state === 'empty' ? '4 4' : undefined}
            />
          )
        })}
      </Svg>
      {members.map((m, i) => {
        const a = (2 * Math.PI * i) / n - Math.PI / 2
        const x = c + r * Math.cos(a)
        const y = c + r * Math.sin(a)
        return (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: x - 30, top: y - 11, width: 60, alignItems: 'center' }}>
            <T style={{ fontFamily: fonts.semibold, fontSize: 13, color: m.current ? p.onSun : m.state === 'empty' ? p.inkFaint : '#2B211A' }}>
              {m.state === 'empty' ? '+' : m.me ? 'You' : String(i + 1)}
            </T>
          </View>
        )
      })}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: c - 46, alignItems: 'center', gap: 2 }}>
        <T v="label" muted>{centerLabel}</T>
        <T v="display" style={{ fontSize: 40, lineHeight: 46 }}>{centerValue}</T>
        {centerNote ? <T v="label" color={p.sunInk}>{centerNote}</T> : null}
      </View>
    </View>
  )
}
