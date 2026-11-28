// Sign In With Solana + Seeker Genesis Token check (mainnet). Sets profiles.verified_seeker.
// The badge is cosmetic: nothing in Turn is gated on it.
//   { action: "nonce" }                                     → server-issued SIWS payload (single use, 5 min)
//   { action: "verify", address, nonce, signature, signedMessage, prefs? } → verifies, checks SGT, saves profile
import { getBase58Encoder, address as toAddress, createSolanaRpc } from 'npm:@solana/kit@^8.6.0'
import { verifySignIn } from 'npm:@solana/wallet-standard-util@^1'
import { getSeekerGenesisTokens } from 'npm:@solana-mobile/skr-genesis-token'
import { admin, env, json, serve } from '../_shared/http.ts'

const DOMAIN = Deno.env.get('SIWS_DOMAIN') ?? 'github.com'
const URI = Deno.env.get('SIWS_URI') ?? 'https://github.com/avishrakshe/Turn---Saving-Circle'

serve(async (body) => {
  const sb = admin()
  if (body.action === 'nonce') {
    const issuedAt = new Date()
    const nonce = crypto.randomUUID().replaceAll('-', '')
    const payload = {
      chainId: 'solana:mainnet',
      domain: DOMAIN,
      uri: URI,
      version: '1',
      nonce,
      issuedAt: issuedAt.toISOString(),
      expirationTime: new Date(issuedAt.getTime() + 300_000).toISOString(),
      statement: 'Sign in to Turn to verify your Seeker (badge only).',
    }
    await sb.from('siws_nonces').insert({ nonce, payload, expires_at: payload.expirationTime })
    return json(payload)
  }

  if (body.action === 'verify') {
    const { address, nonce, signature, signedMessage, prefs } = body
    if (!Array.isArray(signature) || signature.length !== 64 || !Array.isArray(signedMessage)) return json({ error: 'malformed' }, 400)
    // Consume the nonce atomically (delete ... returning).
    const { data: issued } = await sb.from('siws_nonces').delete().eq('nonce', nonce).gt('expires_at', new Date().toISOString()).select('payload').maybeSingle()
    if (!issued) return json({ error: 'invalid or expired nonce' }, 400)
    const publicKey = getBase58Encoder().encode(address)
    if (publicKey.length !== 32) return json({ error: 'malformed address' }, 400)
    const ok = verifySignIn({ ...issued.payload, address } as any, {
      account: { address, chains: [], features: [], publicKey },
      signature: new Uint8Array(signature),
      signedMessage: new Uint8Array(signedMessage),
    } as any)
    if (!ok) return json({ error: 'invalid signature' }, 401)

    const mainnet = createSolanaRpc(env('SOLANA_MAINNET_RPC_URL'))
    const tokens = await getSeekerGenesisTokens(mainnet as any, toAddress(address))
    const mints: string[] = tokens.map((t: any) => String(t.mint))
    let verified = false
    for (const mint of mints) {
      const { error } = await sb.from('seeker_claims').insert({ mint_address: mint, wallet: address })
      if (!error || (await sb.from('seeker_claims').select('wallet').eq('mint_address', mint).single()).data?.wallet === address) verified = true
    }
    const row: Record<string, unknown> = { wallet: address, verified_seeker: verified, seeker_mints: mints, updated_at: new Date().toISOString() }
    if (prefs && typeof prefs === 'object') {
      for (const k of ['language', 'currency', 'timezone', 'display_name']) if (typeof prefs[k] === 'string') row[k] = prefs[k]
    }
    const { error } = await sb.from('profiles').upsert(row)
    if (error) throw error
    return json({ verified_seeker: verified, mints })
  }

  return json({ error: 'unknown action' }, 400)
})
