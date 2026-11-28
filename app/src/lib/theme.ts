import { useColorScheme } from 'react-native'

// Turn design tokens, shared with the website (site/) and the logo: warm paper + ink, deep green for money and
// trust, and sun orange used only for "your turn" / things that need you now.
const light = {
  paper: '#F4F1EA',
  paperRaised: '#FFFFFF',
  paperSunk: '#ECE7DD',
  line: 'rgba(21,21,21,0.09)',
  lineStrong: 'rgba(21,21,21,0.18)',
  ink: '#151515',
  inkMuted: '#6E6A62',
  inkFaint: '#9A958B',
  green: '#1F5A4B',
  greenSoft: '#E2ECE7',
  onGreen: '#F4F1EA',
  sun: '#F2A93B',
  sunSoft: '#FCEBCB',
  sunInk: '#8A5A0E',
  onSun: '#2B1A05',
  ringTrack: '#D2E2DB',
  success: '#1F7A4D',
  successSoft: '#DDEFE4',
  warning: '#9A5B0B',
  warningSoft: '#F8E8CC',
  danger: '#B0322A',
  dangerSoft: '#F7DCD8',
  scrim: 'rgba(21,21,21,0.45)',
  // kept for components that still reference the old names
  marigold: '#F2A93B',
  marigoldSoft: '#FCEBCB',
  marigoldInk: '#8A5A0E',
  onMarigold: '#2B1A05',
  teal: '#1F5A4B',
  tealSoft: '#E2ECE7',
  onTeal: '#F4F1EA',
}

const dark: typeof light = {
  paper: '#121211',
  paperRaised: '#1C1C1A',
  paperSunk: '#0C0C0B',
  line: 'rgba(244,241,234,0.09)',
  lineStrong: 'rgba(244,241,234,0.2)',
  ink: '#F4F1EA',
  inkMuted: '#A7A196',
  inkFaint: '#7A756B',
  green: '#7FC2A9',
  greenSoft: '#18302A',
  onGreen: '#0E1A16',
  sun: '#F2B14F',
  sunSoft: '#3A2A10',
  sunInk: '#F5C46E',
  onSun: '#24170A',
  ringTrack: '#2A3A35',
  success: '#6ACF96',
  successSoft: '#16301F',
  warning: '#F2B75E',
  warningSoft: '#37280F',
  danger: '#F39088',
  dangerSoft: '#3C1B18',
  scrim: 'rgba(0,0,0,0.6)',
  marigold: '#F2B14F',
  marigoldSoft: '#3A2A10',
  marigoldInk: '#F5C46E',
  onMarigold: '#24170A',
  teal: '#7FC2A9',
  tealSoft: '#18302A',
  onTeal: '#0E1A16',
}

export type Palette = typeof light
/** Member colours (the logo's ring uses green dots; these tint member avatars). */
export const AVATARS = ['#CFE3DA', '#F6DDB0', '#E9CFC4', '#D8D3EC', '#D5E6B9', '#C9DDEC', '#EBD2DE', '#E8DCC0']

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 10, md: 14, lg: 22, xl: 28, pill: 999 }

/** Font families (loaded in app/_layout.tsx). With custom fonts, weight comes from the family, not fontWeight. */
export const fonts = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  regular: 'InterTight_400Regular',
  medium: 'InterTight_500Medium',
  semibold: 'InterTight_600SemiBold',
}

export const font = {
  hero: { fontFamily: fonts.serif, fontSize: 52, lineHeight: 56, letterSpacing: -1 },
  display: { fontFamily: fonts.serif, fontSize: 38, lineHeight: 42, letterSpacing: -0.6 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 32, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  medium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0.4 },
  number: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'] as 'tabular-nums'[] },
}
