// Prints the program's well-known PDAs (test USDC mint, faucet). Usage: npx tsx pdas.ts
import { getProgramDerivedAddress } from '@solana/kit'

const PROGRAM = 'CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L'
for (const s of ['usdc', 'faucet']) {
  const [a] = await getProgramDerivedAddress({ programAddress: PROGRAM as any, seeds: [s] })
  console.log(s.padEnd(7), a)
}
