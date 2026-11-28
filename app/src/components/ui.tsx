import { PropsWithChildren, ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AVATARS, font, radius, space, usePalette } from '@/lib/theme'

export function Screen({ children, scroll = true, footer }: PropsWithChildren<{ scroll?: boolean; footer?: ReactNode }>) {
  const p = usePalette()
  const body = <View style={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 }}>{children}</View>
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.paper }} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
      {footer ? <View style={{ padding: space.lg, borderTopWidth: 1, borderColor: p.line }}>{footer}</View> : null}
    </SafeAreaView>
  )
}

type Variant = keyof typeof font
export function T({ v = 'body', muted, color, style, ...rest }: TextProps & { v?: Variant; muted?: boolean; color?: string }) {
  const p = usePalette()
  return <Text {...rest} style={[font[v] as TextStyle, { color: color ?? (muted ? p.inkMuted : p.ink) }, style]} />
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  testID,
  style,
}: {
  title: string
  onPress?: () => void
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'teal'
  disabled?: boolean
  loading?: boolean
  testID?: string
  style?: StyleProp<ViewStyle>
}) {
  const p = usePalette()
  const bg = { primary: p.marigold, secondary: p.paperRaised, ghost: 'transparent', danger: p.dangerSoft, teal: p.teal }[kind]
  const fg = { primary: p.onMarigold, secondary: p.ink, ghost: p.teal, danger: p.danger, teal: p.onTeal }[kind]
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingVertical: 15,
          paddingHorizontal: space.xl,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: kind === 'secondary' ? 1 : 0,
          borderColor: p.line,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          minHeight: 52,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontSize: 16, fontWeight: '700' }}>{title}</Text>}
    </Pressable>
  )
}

export function Card({ children, style, tone }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: 'marigold' | 'teal' | 'danger' | 'warning' }>) {
  const p = usePalette()
  const bg = tone === 'marigold' ? p.marigoldSoft : tone === 'teal' ? p.tealSoft : tone === 'danger' ? p.dangerSoft : tone === 'warning' ? p.warningSoft : p.paperRaised
  return (
    <View style={[{ backgroundColor: bg, borderRadius: radius.lg, borderWidth: 1, borderColor: tone ? 'transparent' : p.line, padding: space.lg, gap: space.sm }, style]}>
      {children}
    </View>
  )
}

export function Row({ children, style, gap = space.sm }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; gap?: number }>) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}

export function KV({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
      <T muted style={{ flexShrink: 1 }}>{k}</T>
      {typeof v === 'string' ? <T v={strong ? 'heading' : 'body'} style={{ textAlign: 'right', flexShrink: 1 }}>{v}</T> : v}
    </Row>
  )
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'marigold' | 'teal' }) {
  const p = usePalette()
  const map = {
    neutral: [p.paperSunk, p.inkMuted],
    success: [p.successSoft, p.success],
    warning: [p.warningSoft, p.warning],
    danger: [p.dangerSoft, p.danger],
    marigold: [p.marigoldSoft, p.marigoldInk],
    teal: [p.tealSoft, p.teal],
  } as const
  const [bg, fg] = map[tone]
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{text}</Text>
    </View>
  )
}

export function Avatar({ label, index = 0, size = 40, ring }: { label: string; index?: number; size?: number; ring?: string }) {
  return (
    <View
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: AVATARS[index % AVATARS.length],
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 3 : 0,
        borderColor: ring,
      }}
    >
      <Text style={{ color: '#2B211A', fontWeight: '700', fontSize: size * 0.38 }}>{label.slice(0, 1).toUpperCase()}</Text>
    </View>
  )
}

export function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const p = usePalette()
  const { label, style, ...rest } = props
  return (
    <View style={{ gap: 6 }}>
      <T v="small" muted>{label}</T>
      <TextInput
        placeholderTextColor={p.inkFaint}
        {...rest}
        style={[{ borderWidth: 1, borderColor: p.line, borderRadius: radius.md, padding: space.md, color: p.ink, fontSize: 17, backgroundColor: p.paperRaised }, style]}
      />
    </View>
  )
}

export function Choice<V extends string | number>({
  options,
  value,
  onChange,
  wrap = true,
}: {
  options: { value: V; label: string }[]
  value: V
  onChange: (v: V) => void
  wrap?: boolean
}) {
  const p = usePalette()
  return (
    <View style={{ flexDirection: 'row', flexWrap: wrap ? 'wrap' : 'nowrap', gap: space.sm }}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: on ? p.teal : p.line,
              backgroundColor: on ? p.tealSoft : p.paperRaised,
            }}
          >
            <Text style={{ color: on ? p.teal : p.ink, fontWeight: on ? '700' : '500' }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="display">{title}</T>
        {subtitle ? <T muted>{subtitle}</T> : null}
      </View>
      {right}
    </Row>
  )
}

export function Banner({ text, tone = 'teal' }: { text: string; tone?: 'teal' | 'warning' | 'danger' | 'marigold' }) {
  return (
    <Card tone={tone} style={{ padding: space.md }}>
      <T v="small">{text}</T>
    </Card>
  )
}

export const styles = StyleSheet.create({ grow: { flex: 1 } })

export function short(a: string, n = 4) {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a
}
