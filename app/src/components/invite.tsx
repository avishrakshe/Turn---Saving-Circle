import type { Address } from '@solana/kit'
import { Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { Button, Card, T } from '@/components/ui'
import { useT } from '@/lib/prefs'
import { usePalette } from '@/lib/theme'

/** Solana-Pay-style invite link: turn://join?circle=<circle PDA>. */
export const inviteUrl = (circle: Address) => `turn://join?circle=${circle}`

export function parseInvite(text: string): Address | null {
  const m = text.match(/circle=([1-9A-HJ-NP-Za-km-z]{32,44})/) ?? text.match(/^([1-9A-HJ-NP-Za-km-z]{32,44})$/)
  return m ? (m[1] as Address) : null
}

export function InviteCard({ circle, name }: { circle: Address; name: string }) {
  const p = usePalette()
  const t = useT()
  const url = inviteUrl(circle)
  return (
    <Card style={{ alignItems: 'center' }}>
      <T muted style={{ textAlign: 'center' }}>{t('shareInviteBody')}</T>
      <View style={{ padding: 16, backgroundColor: '#FFFCF6', borderRadius: 16 }}>
        <QRCode value={url} size={220} color="#2B211A" backgroundColor="#FFFCF6" />
      </View>
      <T v="small" muted selectable style={{ textAlign: 'center' }}>{url}</T>
      <Button
        title={t('share')}
        kind="secondary"
        style={{ alignSelf: 'stretch' }}
        onPress={() => Share.share({ message: `Join my ${name} savings circle on Turn: ${url}` })}
      />
      <View style={{ height: 1, backgroundColor: p.line }} />
    </Card>
  )
}
