import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif'
import { InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold } from '@expo-google-fonts/inter-tight'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { router, Stack } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { ConfirmProvider } from '@/components/confirm'
import { WalletProviders } from '@/components/wallet'
import { PrefsProvider } from '@/lib/prefs'
import { usePalette } from '@/lib/theme'

SplashScreen.preventAutoHideAsync().catch(() => {})

/** Safety net: a render error shows a recoverable screen instead of closing the app. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  console.warn('[turn:ui] screen error', error?.message)
  return (
    <View style={{ flex: 1, backgroundColor: '#F4F1EA', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 }}>
      <Text style={{ fontSize: 22, fontWeight: '600', color: '#151515', textAlign: 'center' }}>Something went wrong</Text>
      <Text style={{ fontSize: 14, color: '#6E6A62', textAlign: 'center' }}>{error?.message}</Text>
      <Pressable onPress={() => retry()} style={{ backgroundColor: '#151515', borderRadius: 999, paddingHorizontal: 28, paddingVertical: 14 }}>
        <Text style={{ color: '#F4F1EA', fontWeight: '600' }}>Try again</Text>
      </Pressable>
      <Pressable onPress={() => router.replace('/')}>
        <Text style={{ color: '#1F5A4B', fontWeight: '600' }}>Go home</Text>
      </Pressable>
    </View>
  )
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2 } } })

function Nav() {
  const p = usePalette()
  // Every screen draws its own compact top bar (components/ui Screen), so native headers are off.
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.paper }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
    </Stack>
  )
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    InterTight_400Regular,
    InterTight_500Medium,
    InterTight_600SemiBold,
  })
  const ready = loaded || !!error // never block the app on fonts: fall back to the system font
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {})
  }, [ready])
  if (!ready) return null

  return (
    <QueryClientProvider client={queryClient}>
      <PrefsProvider>
        <WalletProviders>
          <ConfirmProvider>
            <Nav />
            <StatusBar style="auto" />
          </ConfirmProvider>
        </WalletProviders>
      </PrefsProvider>
    </QueryClientProvider>
  )
}
