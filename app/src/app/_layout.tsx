import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif'
import { InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold } from '@expo-google-fonts/inter-tight'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { ConfirmProvider } from '@/components/confirm'
import { WalletProviders } from '@/components/wallet'
import { PrefsProvider } from '@/lib/prefs'
import { usePalette } from '@/lib/theme'

SplashScreen.preventAutoHideAsync().catch(() => {})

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
