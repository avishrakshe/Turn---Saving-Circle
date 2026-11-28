import type { Address } from '@solana/kit'
import { useLocalSearchParams } from 'expo-router'
import { ActivityIndicator } from 'react-native'
import { PayoutPanel } from '@/components/payout-panel'
import { Header, Screen } from '@/components/ui'
import { useWallet } from '@/components/wallet'
import { useCircle } from '@/lib/hooks'
import { useT } from '@/lib/prefs'

export default function Payout() {
  const { circle } = useLocalSearchParams<{ circle: string }>()
  const { account } = useWallet()
  const view = useCircle(circle as Address)
  const t = useT()
  return (
    <Screen>
      <Header title={t('payout')} subtitle={view.data?.circle.localName} />
      {view.data && account ? <PayoutPanel view={view.data} wallet={account.address} /> : <ActivityIndicator />}
    </Screen>
  )
}
