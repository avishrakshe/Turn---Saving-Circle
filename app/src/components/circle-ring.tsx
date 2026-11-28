import { View } from 'react-native'
import Svg, { Circle as SvgCircle } from 'react-native-svg'
import { Avatar, T } from '@/components/ui'
import { usePalette } from '@/lib/theme'

export type RingMember = { label: string; state: 'paid' | 'unpaid' | 'covered' | 'defaulted' | 'empty'; current?: boolean; me?: boolean }

/** Members around a ring in payout order; the current round's recipient is highlighted. */
export function CircleRing({ members, centerLabel, centerValue, centerNote, size = 300 }: { members: RingMember[]; centerLabel: string; centerValue: string; centerNote?: string; size?: number }) {
  const p = usePalette()
  const r = size / 2 - 34
  const n = Math.max(members.length, 1)
  const stateColor = (s: RingMember['state']) =>
    s === 'paid' ? p.success : s === 'covered' ? p.warning : s === 'defaulted' ? p.danger : s === 'empty' ? p.line : p.lineStrong
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <SvgCircle cx={size / 2} cy={size / 2} r={r} stroke={p.lineStrong} strokeWidth={1.5} strokeDasharray="4 6" fill="none" />
      </Svg>
      {members.map((m, i) => {
        const a = (2 * Math.PI * i) / n - Math.PI / 2
        const x = size / 2 + r * Math.cos(a)
        const y = size / 2 + r * Math.sin(a)
        const s = m.current ? 58 : 46
        return (
          <View key={i} style={{ position: 'absolute', left: x - s / 2, top: y - s / 2, alignItems: 'center' }}>
            <Avatar label={m.label} index={i} size={s} ring={m.current ? p.marigold : stateColor(m.state)} />
            {m.me ? <T v="small" color={p.marigoldInk} style={{ fontWeight: '700' }}>you</T> : null}
          </View>
        )
      })}
      <View style={{ position: 'absolute', left: 0, right: 0, top: size / 2 - 42, alignItems: 'center', gap: 4 }}>
        <T v="label" muted>{centerLabel}</T>
        <T v="title">{centerValue}</T>
        {centerNote ? <T v="small" color={p.marigoldInk} style={{ fontWeight: '700' }}>{centerNote}</T> : null}
      </View>
    </View>
  )
}
