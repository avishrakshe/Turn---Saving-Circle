import { en, type Key } from './en'
import { ar, es, hi, sw, tl } from './others'

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'sw', label: 'Kiswahili' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'tl', label: 'Tagalog' },
  { code: 'ar', label: 'العربية' },
] as const

export type Lang = (typeof LANGUAGES)[number]['code']
const catalogs: Record<Lang, Partial<Record<Key, string>>> = { en, es, sw, hi, tl, ar }

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>) {
  let s = catalogs[lang]?.[key] ?? en[key]
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v))
  return s
}

export const isRtl = (lang: Lang) => lang === 'ar'
export type { Key }
