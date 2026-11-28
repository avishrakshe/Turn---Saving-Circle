import { useColorScheme } from 'react-native'

// Turn design tokens (carried over from the original Turn web app): warm paper, warm ink,
// marigold for "your turn" and primary actions, teal for trust and money.
const light = {
  paper: '#FBF6EE',
  paperRaised: '#FFFCF6',
  paperSunk: '#F3EBDF',
  line: '#E4D8C6',
  lineStrong: '#CDBCA4',
  ink: '#2B211A',
  inkMuted: '#66574B',
  inkFaint: '#8A7A6C',
  marigold: '#EEA722',
  marigoldSoft: '#FBE8C2',
  marigoldInk: '#87540A',
  onMarigold: '#2B1A05',
  teal: '#0E5C55',
  tealSoft: '#DBECE7',
  onTeal: '#FBF6EE',
  success: '#187045',
  successSoft: '#DCEFE3',
  warning: '#92560A',
  warningSoft: '#F8E7CB',
  danger: '#B0322A',
  dangerSoft: '#F7DCD8',
}

const dark: typeof light = {
  paper: '#1B1612',
  paperRaised: '#251E18',
  paperSunk: '#14100D',
  line: '#3A3028',
  lineStrong: '#54473B',
  ink: '#F4EBDF',
  inkMuted: '#BDAE9E',
  inkFaint: '#8F8071',
  marigold: '#F2B441',
  marigoldSoft: '#3D2C12',
  marigoldInk: '#F4BE5A',
  onMarigold: '#24170A',
  teal: '#5FC4B4',
  tealSoft: '#173430',
  onTeal: '#10201D',
  success: '#6ACF96',
  successSoft: '#16301F',
  warning: '#F2B75E',
  warningSoft: '#37280F',
  danger: '#F39088',
  dangerSoft: '#3C1B18',
}

export type Palette = typeof light
export const AVATARS = ['#F3C98B', '#B9DCCF', '#F0B8A4', '#CFC4EA', '#C6DD9F', '#A9CDE6', '#ECC2D6', '#E5D3A8']

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 }
export const font = {
  display: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '700' as const },
  heading: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  small: { fontSize: 13, fontWeight: '400' as const },
  label: { fontSize: 12, fontWeight: '600' as const, letterSpacing: 1.2, textTransform: 'uppercase' as const },
}
