// One wallet API for the whole app. Two transports, both Mobile Wallet Adapter underneath:
//  - "mwa": the standard MWA wallet picker (@wallet-ui/react-native-kit). Works with any MWA
//    wallet, including Fake Wallet on an emulator.
//  - "seeker": "Connect with Seeker" (@solana-mobile/seeker-connect-react-native), shown when
//    the device has a certified Seeker wallet.
// Every signature goes through the confirm sheet + biometrics (see confirm.tsx) before reaching here.
import { SeekerConnect } from '@solana-mobile/seeker-connect-react-native'
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { createSolanaDevnet, MobileWalletProvider, useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useCallback, useContext, useMemo } from 'react'
import { SeekerWalletProvider, useSeekerWallet } from '@/components/seeker-wallet-provider'
import { withComputeBudget } from '@/lib/budget'
import { CONFIG } from '@/lib/config'
import type { TurnRpc } from '@/lib/turn'

export const cluster = createSolanaDevnet({ url: CONFIG.rpcUrl })

/** Removes signer objects for `wallet` from instruction accounts (the role stays a signer role). */
function stripWalletSigners(ixs: Instruction[], wallet: Address): Instruction[] {
  return ixs.map((ix) => ({
    ...ix,
    accounts: ix.accounts?.map((a) => {
      if (!('signer' in a) || a.address !== wallet) return a
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { signer, ...meta } = a as typeof a & { signer: unknown }
      return meta
    }),
  }))
}
const identity = { name: CONFIG.appName, uri: CONFIG.identityUri }

export type WalletAccount = { address: Address; label: string; via: 'mwa' | 'seeker' }

type Ctx = {
  account?: WalletAccount
  rpc: TurnRpc
  seekerAvailable: boolean
  connect: () => Promise<WalletAccount>
  connectSeeker: () => Promise<WalletAccount>
  disconnect: () => Promise<void>
  /** Signs + sends one transaction with the connected wallet, waits for confirmation, returns the signature. */
  send: (ixs: Instruction[]) => Promise<string>
  signMessage: (msg: Uint8Array) => Promise<Uint8Array>
  /** Sign In With Solana with a server-issued payload. Returns the signed message + signature bytes. */
  signIn: (payload: Record<string, unknown>) => Promise<{ signedMessage: Uint8Array; signature: Uint8Array }>
}

const WalletCtx = createContext<Ctx>({} as Ctx)
export const useWallet = () => useContext(WalletCtx)

export function WalletProviders({ children }: PropsWithChildren) {
  return (
    <MobileWalletProvider cluster={cluster} identity={identity}>
      <SeekerWalletProvider cluster={cluster} identity={identity}>
        <UnifiedWallet>{children}</UnifiedWallet>
      </SeekerWalletProvider>
    </MobileWalletProvider>
  )
}

function UnifiedWallet({ children }: PropsWithChildren) {
  const mwa = useMobileWallet()
  const seeker = useSeekerWallet()
  const rpc = mwa.client.rpc as unknown as TurnRpc

  const { data: availability } = useQuery({
    queryKey: ['seeker-availability'],
    queryFn: async () => {
      try {
        await SeekerConnect.configure({ chain: cluster.id, identity })
        return await SeekerConnect.walletAvailability()
      } catch {
        return 'none'
      }
    },
    staleTime: Infinity,
  })

  const account: WalletAccount | undefined = seeker.account
    ? { address: seeker.account.address, label: seeker.account.label, via: 'seeker' }
    : mwa.account
      ? { address: mwa.account.address, label: mwa.account.label ?? 'Wallet', via: 'mwa' }
      : undefined

  const confirm = useCallback(
    async (signature: string, lastValidBlockHeight: bigint) => {
      for (let expired = false; ; ) {
        const { value } = await rpc.getSignatureStatuses([signature as any]).send()
        const status = value[0]
        if (status?.err) throw new Error(`Transaction failed on chain: ${JSON.stringify(status.err, (_, v) => (typeof v === 'bigint' ? String(v) : v))}`)
        if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return signature
        if (expired) throw new Error('Transaction was not confirmed before its blockhash expired. Try again.')
        expired = (await rpc.getBlockHeight({ commitment: 'confirmed' }).send()) > lastValidBlockHeight
        await new Promise((r) => setTimeout(r, 1000))
      }
    },
    [rpc],
  )

  const value = useMemo<Ctx>(
    () => ({
      account,
      rpc,
      seekerAvailable: availability === 'certified',
      async connect() {
        const a = await mwa.connect()
        return { address: a.address, label: a.label ?? 'Wallet', via: 'mwa' }
      },
      async connectSeeker() {
        const a = await seeker.connect()
        return { address: a.address, label: a.label, via: 'seeker' }
      },
      async disconnect() {
        if (seeker.account) await seeker.disconnect()
        if (mwa.account) await mwa.disconnect()
      },
      async send(ixs) {
        if (!account) throw new Error('Connect a wallet first')
        // Simulate + size compute units + priority fee before the wallet opens (fails early with a readable error).
        // Then drop the placeholder (noop) signers our builders attach for the wallet's address: wallet-ui adds the
        // wallet's real signer as fee payer, and @solana/kit rejects two signer objects for one address (#5508000).
        const budgeted = stripWalletSigners(await withComputeBudget(rpc, account.address, ixs), account.address)
        const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
        if (account.via === 'seeker') return confirm(await seeker.sendTransactions(budgeted), bh.lastValidBlockHeight)
        // MWA: the wallet only signs; Turn sends to devnet itself. With sign-and-send the wallet submits through its
        // own network setting, so a wallet on mainnet/testnet (or a busy wallet RPC) silently drops devnet transactions.
        const tx = compileTransaction(
          pipe(
            createTransactionMessage({ version: 0 }),
            (m) => setTransactionMessageFeePayer(account.address, m),
            (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
            (m) => appendTransactionMessageInstructions(budgeted, m),
          ),
        )
        console.log('[turn:tx] asking wallet to sign', budgeted.length, 'instructions')
        const signed = await mwa.signTransactions(tx)
        console.log('[turn:tx] signed by wallet, sending to devnet')
        const sig = await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' }).send()
        console.log('[turn:tx] sent', sig)
        return confirm(sig, bh.lastValidBlockHeight)
      },
      async signMessage(msg) {
        if (!account) throw new Error('Connect a wallet first')
        return account.via === 'seeker' ? seeker.signMessages(msg) : mwa.signMessages(msg)
      },
      async signIn(payload) {
        if (!account) throw new Error('Connect a wallet first')
        const p = { ...payload, address: account.address } as any
        const r: any = account.via === 'seeker' ? await seeker.signIn(p) : await mwa.signIn(p)
        return { signedMessage: new Uint8Array(r.signedMessage), signature: new Uint8Array(r.signature) }
      },
    }),
    [account, availability, confirm, mwa, rpc, seeker],
  )

  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>
}
