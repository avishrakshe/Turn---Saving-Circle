// Turn UI kit. One visual language across the app: paper surfaces with hairline borders, Instrument Serif for numbers
// and titles, Inter Tight for text, green for money/trust, sun orange only for "your turn".
import Feather from '@expo/vector-icons/Feather'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { PropsWithChildren, ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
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
import Svg, { Circle as SvgCircle } from 'react-native-svg'
import { AVATARS, font, fonts, radius, space, usePalette } from '@/lib/theme'

export type IconName = React.ComponentProps<typeof Feather>['name']
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const p = usePalette()
  return <Feather name={name} size={size} color={color ?? p.ink} />
}

const tap = () => Haptics.selectionAsync().catch(() => {})

// ───────── layout ─────────

/**
 * A screen: compact top bar (back button when there is somewhere to go back to), scrollable body, and an optional
 * footer pinned above the home indicator for the primary action (thumb reach).
 */
export function Screen({
  children,
  scroll = true,
  footer,
  back = true,
  title,
  right,
  refreshing,
  onRefresh,
}: PropsWithChildren<{ scroll?: boolean; footer?: ReactNode; back?: boolean; title?: string; right?: ReactNode; refreshing?: boolean; onRefresh?: () => void }>) {
  const p = usePalette()
  const canBack = back && router.canGoBack()
  const body = <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.lg, paddingBottom: footer ? space.xl : 120 }}>{children}</View>
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.paper }} edges={['top', 'left', 'right']}>
      {canBack || title || right ? (
        <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, gap: space.sm }}>
          {canBack ? (
            <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 }}>
              <Icon name="arrow-left" size={22} />
            </Pressable>
          ) : (
            <View style={{ width: space.sm }} />
          )}
          <Text numberOfLines={1} style={[font.heading, { flex: 1, color: p.ink }]}>{title ?? ''}</Text>
          {right}
        </View>
      ) : null}
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={p.green} colors={[p.green]} /> : undefined}>
          {body}
        </ScrollView>
      ) : (
        body
      )}
      {footer ? (
        <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: p.lineStrong, backgroundColor: p.paper, gap: space.sm }}>
          {footer}
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  )
}

type Variant = keyof typeof font
export function T({ v = 'body', muted, faint, color, style, ...rest }: TextProps & { v?: Variant; muted?: boolean; faint?: boolean; color?: string }) {
  const p = usePalette()
  return <Text {...rest} style={[font[v] as TextStyle, { color: color ?? (faint ? p.inkFaint : muted ? p.inkMuted : p.ink) }, style]} />
}

export function Row({ children, style, gap = space.sm }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; gap?: number }>) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}

/** Large page title (serif) with optional subtitle and trailing element. */
export function Header({ title, subtitle, right, eyebrow }: { title: string; subtitle?: string; right?: ReactNode; eyebrow?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <View style={{ flex: 1, gap: 4 }}>
        {eyebrow ? <T v="label" muted>{eyebrow}</T> : null}
        <T v="display">{title}</T>
        {subtitle ? <T muted>{subtitle}</T> : null}
      </View>
      {right}
    </Row>
  )
}

/** Section heading with an optional action on the right. */
export function Section({ title, action, onAction, children }: PropsWithChildren<{ title: string; action?: string; onAction?: () => void }>) {
  const p = usePalette()
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 2 }}>
        <T v="label" muted>{title}</T>
        {action ? (
          <Pressable onPress={onAction} hitSlop={8}>
            <T v="label" color={p.green}>{action}</T>
          </Pressable>
        ) : null}
      </Row>
      {children}
    </View>
  )
}

// ───────── surfaces ─────────

type Tone = 'sun' | 'green' | 'danger' | 'warning' | 'sunk' | 'marigold' | 'teal'
export function Card({ children, style, tone, padded = true, onPress }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: Tone; padded?: boolean; onPress?: () => void }>) {
  const p = usePalette()
  const t = tone === 'marigold' ? 'sun' : tone === 'teal' ? 'green' : tone
  const bg = t === 'sun' ? p.sunSoft : t === 'green' ? p.greenSoft : t === 'danger' ? p.dangerSoft : t === 'warning' ? p.warningSoft : t === 'sunk' ? p.paperSunk : p.paperRaised
  const base: StyleProp<ViewStyle> = [{ backgroundColor: bg, borderRadius: radius.lg, borderWidth: t ? 0 : StyleSheet.hairlineWidth, borderColor: p.lineStrong, padding: padded ? 18 : 0, gap: space.sm, overflow: 'hidden' }, style]
  if (!onPress) return <View style={base}>{children}</View>
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      {children}
    </Pressable>
  )
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const p = usePalette()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.lineStrong, marginLeft: inset }} />
}

export function Banner({ text, tone = 'green', icon, action, onAction }: { text: string; tone?: 'green' | 'teal' | 'warning' | 'danger' | 'sun' | 'marigold'; icon?: IconName; action?: string; onAction?: () => void }) {
  const p = usePalette()
  const t = tone === 'teal' ? 'green' : tone === 'marigold' ? 'sun' : tone
  const fg = t === 'green' ? p.green : t === 'warning' ? p.warning : t === 'danger' ? p.danger : p.sunInk
  return (
    <Card tone={t} style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Icon name={icon ?? (t === 'danger' || t === 'warning' ? 'alert-circle' : 'info')} size={18} color={fg} />
        <View style={{ flex: 1, gap: 6 }}>
          <T v="small" color={p.ink}>{text}</T>
          {action ? (
            <Pressable onPress={onAction} hitSlop={6}>
              <T v="label" color={fg}>{action} →</T>
            </Pressable>
          ) : null}
        </View>
      </Row>
    </Card>
  )
}

// ───────── actions ─────────

type ButtonKind = 'primary' | 'accent' | 'sun' | 'secondary' | 'ghost' | 'danger' | 'teal'
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  testID,
  style,
  icon,
  size = 'lg',
}: {
  title: string
  onPress?: () => void
  kind?: ButtonKind
  disabled?: boolean
  loading?: boolean
  testID?: string
  style?: StyleProp<ViewStyle>
  icon?: IconName
  size?: 'lg' | 'sm'
}) {
  const p = usePalette()
  const k = kind === 'teal' ? 'accent' : kind
  const bg = { primary: p.ink, accent: p.green, sun: p.sun, secondary: p.paperRaised, ghost: 'transparent', danger: p.dangerSoft }[k]
  const fg = { primary: p.paper, accent: p.onGreen, sun: p.onSun, secondary: p.ink, ghost: p.green, danger: p.danger }[k]
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={() => {
        tap()
        onPress?.()
      }}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          minHeight: size === 'lg' ? 54 : 40,
          paddingHorizontal: size === 'lg' ? space.xl : space.lg,
          flexDirection: 'row',
          gap: space.sm,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: k === 'secondary' ? StyleSheet.hairlineWidth : 0,
          borderColor: p.lineStrong,
          opacity: disabled ? 0.4 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'lg' ? 18 : 16} color={fg} /> : null}
          <Text style={{ color: fg, fontFamily: fonts.semibold, fontSize: size === 'lg' ? 16 : 14 }}>{title}</Text>
        </>
      )}
    </Pressable>
  )
}

/** Round quick action with a caption (wallet-style action row). */
export function IconAction({ icon, label, onPress, tone, testID }: { icon: IconName; label: string; onPress?: () => void; tone?: 'sun' | 'green'; testID?: string }) {
  const p = usePalette()
  const bg = tone === 'sun' ? p.sun : tone === 'green' ? p.green : p.paperRaised
  const fg = tone === 'sun' ? p.onSun : tone === 'green' ? p.onGreen : p.ink
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap()
        onPress?.()
      }}
      style={({ pressed }) => ({ alignItems: 'center', gap: 8, flex: 1, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: tone ? 0 : StyleSheet.hairlineWidth, borderColor: p.lineStrong }}>
        <Icon name={icon} size={22} color={fg} />
      </View>
      <T v="label" numberOfLines={1}>{label}</T>
    </Pressable>
  )
}

/** List row: leading icon/avatar, title + subtitle, trailing value or element, optional chevron. */
export function ListRow({
  icon,
  leading,
  title,
  subtitle,
  value,
  right,
  onPress,
  chevron,
  tone,
}: {
  icon?: IconName
  leading?: ReactNode
  title: string
  subtitle?: string
  value?: string
  right?: ReactNode
  onPress?: () => void
  chevron?: boolean
  tone?: 'green' | 'sun' | 'danger'
}) {
  const p = usePalette()
  const tint = tone === 'sun' ? [p.sunSoft, p.sunInk] : tone === 'danger' ? [p.dangerSoft, p.danger] : [p.greenSoft, p.green]
  const content = (
    <Row gap={space.md} style={{ paddingVertical: 12, minHeight: 56 }}>
      {leading ??
        (icon ? (
          <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={18} color={tint[1]} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="medium" numberOfLines={2}>{title}</T>
        {subtitle ? <T v="small" muted numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {value ? <T v="medium" style={{ textAlign: 'right' }}>{value}</T> : null}
      {right}
      {chevron ? <Icon name="chevron-right" size={18} color={p.inkFaint} /> : null}
    </Row>
  )
  if (!onPress) return content
  return (
    <Pressable onPress={() => { tap(); onPress() }} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {content}
    </Pressable>
  )
}

export function KV({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 6, alignItems: 'flex-start' }} gap={space.lg}>
      <T muted style={{ flexShrink: 1 }}>{k}</T>
      {typeof v === 'string' ? <T v={strong ? 'number' : 'medium'} style={{ textAlign: 'right', flexShrink: 1 }}>{v}</T> : v}
    </Row>
  )
}

export function Pill({ text, tone = 'neutral', icon }: { text: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'sun' | 'green' | 'marigold' | 'teal'; icon?: IconName }) {
  const p = usePalette()
  const map = {
    neutral: [p.paperSunk, p.inkMuted],
    success: [p.successSoft, p.success],
    warning: [p.warningSoft, p.warning],
    danger: [p.dangerSoft, p.danger],
    sun: [p.sunSoft, p.sunInk],
    marigold: [p.sunSoft, p.sunInk],
    green: [p.greenSoft, p.green],
    teal: [p.greenSoft, p.green],
  } as const
  const [bg, fg] = map[tone]
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      {icon ? <Feather name={icon} size={12} color={fg} /> : null}
      <Text numberOfLines={1} style={{ color: fg, fontSize: 12, fontFamily: fonts.medium }}>{text}</Text>
    </View>
  )
}

export function Avatar({ label, index = 0, size = 40, ring }: { label: string; index?: number; size?: number; ring?: string }) {
  return (
    <View
      accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AVATARS[index % AVATARS.length], alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 3 : 0, borderColor: ring }}
    >
      <Text style={{ color: '#2B211A', fontFamily: fonts.semibold, fontSize: size * 0.36 }}>{label.slice(0, 2).toUpperCase()}</Text>
    </View>
  )
}

// ───────── inputs ─────────

export function Field(props: React.ComponentProps<typeof TextInput> & { label: string; big?: boolean; suffix?: string; hint?: string }) {
  const p = usePalette()
  const { label, style, big, suffix, hint, ...rest } = props
  return (
    <View style={{ gap: 6 }}>
      <T v="label" muted>{label}</T>
      <Row style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: p.lineStrong, borderRadius: radius.md, backgroundColor: p.paperRaised, paddingHorizontal: space.lg }}>
        <TextInput
          placeholderTextColor={p.inkFaint}
          {...rest}
          style={[{ flex: 1, color: p.ink, paddingVertical: big ? 10 : 14, fontFamily: big ? fonts.serif : fonts.regular, fontSize: big ? 40 : 16 }, style]}
        />
        {suffix ? <T v="medium" muted>{suffix}</T> : null}
      </Row>
      {hint ? <T v="small" faint>{hint}</T> : null}
    </View>
  )
}

/** Chips. `scroll` lays them out in one horizontal row (long lists such as currencies). */
export function Choice<V extends string | number>({
  options,
  value,
  onChange,
  scroll,
}: {
  options: { value: V; label: string }[]
  value: V
  onChange: (v: V) => void
  wrap?: boolean
  scroll?: boolean
}) {
  const p = usePalette()
  const chips = options.map((o) => {
    const on = o.value === value
    return (
      <Pressable
        key={String(o.value)}
        onPress={() => {
          tap()
          onChange(o.value)
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: on ? p.ink : p.lineStrong, backgroundColor: on ? p.ink : p.paperRaised }}
      >
        <Text style={{ color: on ? p.paper : p.ink, fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 14 }}>{o.label}</Text>
      </Pressable>
    )
  })
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }} style={{ marginHorizontal: -2 }}>
        {chips}
      </ScrollView>
    )
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{chips}</View>
}

/** Segmented control: equal-width options on a sunk track. */
export function Segmented<V extends string | number>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const p = usePalette()
  return (
    <Row gap={4} style={{ backgroundColor: p.paperSunk, borderRadius: radius.md, padding: 4 }}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tap()
              onChange(o.value)
            }}
            style={{ flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center', backgroundColor: on ? p.paperRaised : 'transparent', borderWidth: on ? StyleSheet.hairlineWidth : 0, borderColor: p.lineStrong }}
          >
            <Text numberOfLines={1} style={{ color: on ? p.ink : p.inkMuted, fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </Row>
  )
}

// ───────── brand ─────────

/** The Turn mark: six members on a ring, one highlighted ("your turn"). */
export function Logo({ size = 28 }: { size?: number }) {
  const p = usePalette()
  const pts = Array.from({ length: 6 }, (_, i) => (i * 60 - 90) * (Math.PI / 180))
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <SvgCircle cx={32} cy={32} r={18} fill="none" stroke={p.ringTrack} strokeWidth={2.6} />
      {pts.map((a, i) => (
        <SvgCircle key={i} cx={32 + Math.cos(a) * 18} cy={32 + Math.sin(a) * 18} r={5.6} fill={i === 1 ? p.sun : p.green} />
      ))}
    </Svg>
  )
}

/**
 * A circle at a glance, in the logo's language: one dot per seat around a ring.
 * Paid this round = green, the member whose turn it is = sun, still to pay = outline, empty seat = track.
 */
export function MemberDots({ seats, filled, paid = [], current = -1, size = 44 }: { seats: number; filled: number; paid?: boolean[]; current?: number; size?: number }) {
  const p = usePalette()
  const r = 18
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <SvgCircle cx={32} cy={32} r={r} fill="none" stroke={p.ringTrack} strokeWidth={2.6} />
      {Array.from({ length: seats }, (_, i) => {
        const a = (i / seats) * Math.PI * 2 - Math.PI / 2
        const cx = 32 + Math.cos(a) * r
        const cy = 32 + Math.sin(a) * r
        const dot = seats > 8 ? 4.2 : 5.6
        if (i >= filled) return <SvgCircle key={i} cx={cx} cy={cy} r={dot - 1.4} fill={p.paperRaised} stroke={p.ringTrack} strokeWidth={2} />
        if (i === current) return <SvgCircle key={i} cx={cx} cy={cy} r={dot + 0.6} fill={p.sun} />
        return <SvgCircle key={i} cx={cx} cy={cy} r={dot} fill={paid[i] === false ? p.paperRaised : p.green} stroke={p.green} strokeWidth={paid[i] === false ? 2 : 0} />
      })}
    </Svg>
  )
}

export const styles = StyleSheet.create({ grow: { flex: 1 } })

export function short(a: string, n = 4) {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a
}
