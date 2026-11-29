import { loadFont as loadSerif } from '@remotion/google-fonts/InstrumentSerif'
import { loadFont as loadSans } from '@remotion/google-fonts/InterTight'
import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono'

export const serif = loadSerif().fontFamily
export const sans = loadSans().fontFamily
export const mono = loadMono().fontFamily

// Same palette as the app, website and logo.
export const C = {
  paper: '#F4F1EA',
  paper2: '#ECE7DD',
  ink: '#151515',
  muted: '#6E6A62',
  green: '#1F5A4B',
  greenSoft: '#DCE6DF',
  sun: '#F2A93B',
  ring: '#D2E2DB',
  dark: '#111110',
  sepia: '#2A2117',
  sepiaLight: '#C9A97A',
}

export const FPS = 30
