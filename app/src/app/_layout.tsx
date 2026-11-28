import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { ConfirmProvider } from '@/components/confirm'
import { WalletProviders } from '@/components/wallet'
import { PrefsProvider } from '@/lib/prefs'
import { usePalette } from '@/lib/theme'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2 } } })

function Nav() {
  const p = usePalette()
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.paper },
        headerTintColor: p.ink,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: p.paper },
        headerTitle: '',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
    </Stack>
  )
}

export default function RootLayout() {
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
