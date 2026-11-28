import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Localization from 'expo-localization'
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { LANGUAGES, translate, type Key, type Lang } from './i18n'

export type Prefs = {
  lang: Lang
  currency: string
  timezone: string
  onboarded: boolean
}

const KEY = 'turn.prefs.v1'

function defaults(): Prefs {
  const loc = Localization.getLocales()[0]
  const cal = Localization.getCalendars()[0]
  const lang = (LANGUAGES.find((l) => l.code === loc?.languageCode)?.code ?? 'en') as Lang
  return {
    lang,
    currency: loc?.currencyCode ?? 'USD',
    timezone: cal?.timeZone ?? 'UTC',
    onboarded: false,
  }
}

type Ctx = {
  prefs: Prefs
  ready: boolean
  update: (p: Partial<Prefs>) => void
  t: (key: Key, vars?: Record<string, string | number>) => string
}

const PrefsContext = createContext<Ctx>({} as Ctx)

export function PrefsProvider({ children }: PropsWithChildren) {
  const [prefs, setPrefs] = useState<Prefs>(defaults)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setPrefs((p) => ({ ...p, ...JSON.parse(raw) })))
      .finally(() => setReady(true))
  }, [])

  const update = useCallback((p: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...p }
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
      return next
    })
  }, [])

  const value = useMemo<Ctx>(
    () => ({ prefs, ready, update, t: (key, vars) => translate(prefs.lang, key, vars) }),
    [prefs, ready, update],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export const usePrefs = () => useContext(PrefsContext)
export const useT = () => useContext(PrefsContext).t
