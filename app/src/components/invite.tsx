import type { Address } from '@solana/kit'
import { Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { Button, Card, T } from '@/components/ui'
import { CONFIG } from '@/lib/config'
import { useT } from '@/lib/prefs'
import { usePalette } from '@/lib/theme'

/** Solana-Pay-style invite link: turn://join?circle=<circle PDA>. */
export const inviteUrl = (circle: Address) => `turn://join?circle=${circle}`

/** Solana Actions endpoint for a circle (supabase/functions/actions); '' when the backend is not configured. */
export const actionUrl = (circle: Address, extra = '') => (CONFIG.actionsUrl ? `${CONFIG.actionsUrl}?circle=${circle}${extra}` : '')

/** Blink: opens the circle's action card in any browser wallet (Dialect's interstitial, devnet). */
export const blinkUrl = (circle: Address) => `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl(circle))}&cluster=devnet`

/** Solana Pay transaction request that pays `member`'s current round (the link is URL-encoded, as the spec requires). */
export const solanaPayUrl = (circle: Address, member: Address) => `solana:${encodeURIComponent(actionUrl(circle, `&do=remit&member=${member}`))}`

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
      {CONFIG.actionsUrl ? (
        <>
          <View style={{ height: 1, backgroundColor: p.line, alignSelf: 'stretch' }} />
          <T v="small" muted style={{ textAlign: 'center' }}>{t('shareBlinkBody')}</T>
          <Button
            title={t('shareBlink')}
            kind="ghost"
            style={{ alignSelf: 'stretch' }}
            onPress={() => Share.share({ message: `Join my ${name} savings circle (Solana devnet): ${blinkUrl(circle)}` })}
          />
        </>
      ) : null}
    </Card>
  )
}

/** Remittance into the circle: family scans with any Solana Pay wallet; the transaction pays this member's round. */
export function FamilyPayCard({ circle, member, amount, name }: { circle: Address; member: Address; amount: string; name: string }) {
  const t = useT()
  if (!CONFIG.actionsUrl) return null
  const url = solanaPayUrl(circle, member)
  return (
    <Card style={{ alignItems: 'center' }}>
      <T v="heading">{t('familyPay')}</T>
      <T muted style={{ textAlign: 'center' }}>{t('familyPayBody', { amount })}</T>
      <View style={{ padding: 16, backgroundColor: '#FFFCF6', borderRadius: 16 }}>
        <QRCode value={url} size={200} color="#2B211A" backgroundColor="#FFFCF6" />
      </View>
      <Button
        title={t('shareFamilyPay')}
        kind="secondary"
        style={{ alignSelf: 'stretch' }}
        onPress={() =>
          Share.share({ message: `Please help pay my ${amount} for our ${name} savings circle on Turn. Scan or open with a Solana wallet (devnet): ${url}\nOr in a browser: ${blinkUrl(circle)}` })
        }
      />
    </Card>
  )
}
