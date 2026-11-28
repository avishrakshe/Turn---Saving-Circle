# Turn — the world's oldest savings system, now borderless

**Turn** is a savings circle (ROSCA) app for Solana Seeker and any Android phone. A Solana program holds the pot instead of a person.

- **Problem:** savings circles (tanda, susu, esusu, chama, stokvel, hui, kye, arisan, paluwagan, tontine, equb, committee, chit…) break when members live in different places, use different currencies, or the one cash holder disappears with the pot.
- **Solution:** members contribute USDC to a program-owned vault on Solana. Amounts show in each member's own currency, reminders come in their own language, and payout order comes from on-chain reputation.
- **Default protection:** if someone receives the pot and then stops paying, their collateral, their held-back share and a shared reserve pay everyone else in full.

> Hackathon build on **Solana devnet** with **test USDC** from the program's own faucet. No real money.

## Live demo

- **Website:** [turn-savings-circle.vercel.app](https://turn-savings-circle.vercel.app) explains what Turn is, how to use it, and what savings circles are called around the world, with the APK download (source in `site/`).
- **In a browser, no install:** [**try the live demo circle**](https://turn-savings-circle.vercel.app/try): our own Solana Actions client, which works with any Wallet Standard wallet. Switch Phantom or Solflare to **devnet**, then join, pay a round, pay *for* another member, or run the payout. Each button is a real devnet transaction built by the program's Codama client.
- **On Android:** [download the APK](https://turn-apk.vercel.app/turn.apk) (mirror, because some networks block GitHub's download host) or get it from [Releases](https://github.com/avishrakshe/Turn---Saving-Circle/releases) (steps below).
- **Demo video (< 3 min):** _(link)_. Script: [`docs/demo-script.md`](docs/demo-script.md).

### Why it's DeFi
A savings circle is the oldest credit product in the world: each round, one member gets an interest-free advance funded by the others. Turn puts that on Solana as an **SPL stablecoin savings product with an on-chain credit model**:
- **Credit model:** a non-transferable `Reputation` account (on time, late, defaults, circles completed) decides payout order. Members with a clean history get the pot early, and defaulters always go last.
- **Collateral and loss protection:** collateral, a held-back share and a pooled reserve make every other member whole if a winner walks away. `create_circle` enforces this as an on-chain invariant.
- **Remittances into savings (Solana Pay):** family abroad scans a Solana Pay QR with any wallet. One transaction sends the member's share and, if auto-pay is on, lands it in the circle vault through the permissionless `collect`. No new program instruction was needed, because SPL Token delegation, Memo and Turn compose.
- **Capped automation:** auto-pay is an SPL `approve` to the circle PDA for exactly N rounds. It is revocable, and anyone can trigger it.

---

## Try it in 5 steps

1. **Install the APK** from the latest [GitHub Release](https://github.com/avishrakshe/Turn---Saving-Circle/releases) on an Android phone or emulator.
2. **Install a Mobile Wallet Adapter wallet.** On an emulator, use **Fake Wallet** (`npx solana-mobile@latest device install fakewallet`). On a Seeker, the **Connect with Seeker** button appears automatically.
3. **Connect, then tap “Get test funds”.** You get 1 devnet SOL (airdrop) plus 500 test USDC from the program faucet. If the public devnet airdrop is rate limited, the app shows your address and a faucet.solana.com link.
4. **Join the live demo circle** from *Open circles you can join* on Home, or scan its QR. It has 4 seats and 2-minute rounds; three bots have already joined.
5. **Pay round 1, wait for the deadline, then tap “Run the circle”.** Anyone can trigger this: it pulls the bots' auto-payments and pays out the round. In round 2 the first bot, which has already received the pot, stops paying. After the 30-second grace period, “Run the circle” seizes its collateral and holdback, the reserve covers the rest, and the next member is still paid in full. The default is written to that bot's on-chain Reputation.

---

## On-chain

| | Devnet address |
|---|---|
| Program `turn` | [`CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L`](https://explorer.solana.com/address/CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L?cluster=devnet) |
| Test USDC mint (PDA `["usdc"]`, 6 decimals) | [`G5sUtSQXPMuEa47yQRmGZFQmuogDer3CjvKiTTFvDkcr`](https://explorer.solana.com/address/G5sUtSQXPMuEa47yQRmGZFQmuogDer3CjvKiTTFvDkcr?cluster=devnet) |
| Faucet state (PDA `["faucet"]`) | [`7yJ6Q4BFJoGxMxa85FGvjFLqneTcezN63ZDakzkVHm3e`](https://explorer.solana.com/address/7yJ6Q4BFJoGxMxa85FGvjFLqneTcezN63ZDakzkVHm3e?cluster=devnet) |

### Accounts (PDAs)
`Circle ["circle", creator, id]`, `Vault ["vault", circle]` and `Reserve ["reserve", circle]` (token accounts owned by the circle PDA), `Member ["member", circle, wallet]`, `Reputation ["rep", wallet]` (non-transferable: no instruction moves it), `FaucetState ["faucet"]`, `FaucetClaim ["claim", wallet, day]`.

### Instructions
`init_faucet`, `faucet_mint` (daily cap per wallet), `create_circle`, `join`, `contribute` (partial payments, late fee after grace), `collect` (auto-pay, see below), `payout` (permissionless), `cover_shortfall`, `slash`, `release_holdback`, `close_circle`, `settle_member`.

Money leaves the vault and reserve only through `payout`, `release_holdback`, `cover_shortfall`/`slash` (vault ↔ reserve) and `settle_member`. All arithmetic is checked and every deadline comes from `Clock`.

---

## Architecture

```
Turn app (Expo / React Native, Android)
  camera QR · push reminders · biometrics · Circle Agent
     │ sign (MWA / Seeker Connect)        │ optional backend
     ▼                                    ▼
 Wallet (Fake Wallet, Seed Vault…)    Supabase Edge Functions ── Firecrawl · Claude · ElevenLabs
     │ signed tx                          │ reads devnet (Codama decoders)
     ▼                                    ▼
          turn program on Solana devnet  (circle · vault · reserve · member · reputation PDAs, test USDC)
```

The phone only signs. Supabase never holds funds or keys, and all API keys live in Supabase secrets.

### Default protection, worked example

5 members, 10 USDC each, so the pot is 50. The holdback is 40% and the reserve cut is 20%.

- **Round 1:** A receives the pot. 20 is held back, leaving **30 net of holdback**. The reserve takes its 10 cut, so A's wallet gets 20.
- **A still owes 40** (4 more rounds) and stops paying.
- Each later round, after the deadline plus grace, anyone can call `slash`. **A loses the 20 holdback and the 10 collateral**, **the reserve covers the remaining 10**, and each later winner still gets the full payout.
- At the end, the unused reserve is split among members who never defaulted. **Nobody else ends with less than if A had paid.** `program/tests/turn.ts` checks this exactly.

`create_circle` enforces this guarantee: `(holdback + reserve) × members ≥ 100% × (members − 2)`, so a round-1 walk-away is always fully covered. Payout order comes from Reputation. A member with a past default always goes last, and the “Verified Seeker” hint is only a low-weight tie-breaker.

### Auto-pay (Agentic)

A member approves the **circle PDA** as an SPL delegate for exactly N contributions. The permissionless `collect` instruction can then pull only what that member owes for the current round, so the allowance is capped by SPL and by the program. Revoke it at any time. Each agent decision (join risk score, auto-pay, “pay my share”) is SHA-256 hashed and written on-chain with the **SPL Memo** program in the same transaction.

---

### Blinks and Solana Pay (one endpoint, two standards)

`supabase/functions/actions` serves the [Solana Actions](https://solana.com/docs/advanced/actions) spec (v2.4, devnet `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`). Solana Pay transaction requests use the same GET/POST shape, so one URL works both as a Blink and as a `solana:` QR.

| `?circle=<addr>&do=` | Transaction built for the signer |
|---|---|
| *(GET)* | Action card with live circle state; buttons depend on status |
| `join` | Tops up test USDC if short (`faucet_mint`), then `join` |
| `pay` | `contribute` for what you owe now (late fee included) |
| `remit&member=<wallet>` | Create ATA (idempotent) + `transferChecked` + Memo, and `collect` into the vault when the member has auto-pay on |
| `run` | Every permissionless step that is due: `collect`, `cover_shortfall`, `slash`, `payout`, `close_circle`, `settle_member` |
| `faucet` | 500 test USDC |
| `done` | Chained `post` callback that returns a `completed` card with the explorer link |

Every transaction is **simulated before the wallet sees it**. The compute-unit limit is set from the simulation (+15%), with a priority fee at the p75 of recent fees on the same writable accounts (`@solana-program/compute-budget`). A failing simulation returns the program's own error text, not a generic wallet failure. The app sends its transactions the same way (`app/src/lib/budget.ts`), and the circle screen updates live over WebSocket `accountNotifications`, with polling as the fallback.

`scripts/e2e-actions.ts` (`npm run e2e:actions`) runs the whole flow on devnet against a throwaway circle, signing each transaction exactly as a wallet would: joins, a remittance with auto-collect, a remittance without it, payments, the refusals, and the payout after the deadline.

## Repository

```
program/    Anchor 1.0 workspace — programs/turn (Rust), tests/turn.ts (LiteSVM), codama.ts
app/        Expo app (from solana-mobile expo-kit-minimal) — src/app (screens), src/lib, src/generated (Codama client)
supabase/   migrations (tables + RLS) and functions (actions [Blinks + Solana Pay], verify-seeker, scam-check, fx-refresh, agent, voice-reminder)
scripts/    demo-circle.ts (demo circles + keeper), e2e-actions.ts (devnet E2E of the actions endpoint), pdas.ts
```

## Setup

### Program (WSL/Linux; Anchor 1.0.2, Solana CLI 3.1.x)
```bash
cd program
npm install
anchor build
npx tsx codama.ts                                   # regenerate the @solana/kit client (program, app, supabase)
anchor test --skip-local-validator --skip-deploy   # = npx tsx --test tests/turn.ts (LiteSVM; 12 tests)
anchor deploy --provider.cluster devnet
```

### Demo circles
```bash
cd scripts && npm install
npm run init-faucet   # once
npm run demo          # creates 2 demo circles with 3 funded bots each
npm run keeper        # optional: runs the permissionless steps every 15 s
```

### App
```bash
cd app
npm install
npm run android                 # Expo development build (Expo Go cannot load MWA)
# release APK
npx expo prebuild -p android && cd android && ./gradlew assembleRelease
```
Optional backend: set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` at build time. Without them, every backend feature is hidden rather than faked.

### Supabase
```bash
supabase link --project-ref <ref>
supabase db push
supabase functions deploy actions --no-verify-jwt   # public Blinks / Solana Pay endpoint (needs Docker for bundling)
supabase functions deploy verify-seeker scam-check fx-refresh agent voice-reminder
supabase secrets set ANTHROPIC_API_KEY=… FIRECRAWL_API_KEY=… ELEVENLABS_API_KEY=… SOLANA_MAINNET_RPC_URL=…
# optional: ELEVENLABS_VOICE_ID, DEVNET_RPC_URL, FX_SOURCE_URL, SIWS_DOMAIN, SIWS_URI
```
Create a public Storage bucket named `voice`, then schedule `fx-refresh` hourly with pg_cron + pg_net.

---

## Solana SDKs used

| Library | Where | What for |
|---|---|---|
| **Anchor 1.0** (Rust) | `program/` | The `turn` program: PDAs, `init_if_needed`, checked math, `Clock` deadlines, CPI into SPL Token / ATA |
| **anchor-spl** | `program/` | Vault and reserve token accounts owned by the circle PDA, signed transfers |
| **Codama** | `program/codama.ts` | Generates one typed Kit client from the IDL, emitted three times: Node (tests, scripts), React Native (app), Deno (Edge Functions) |
| **@solana/kit 8** | everywhere | RPC, transaction messages (`pipe`), signers, codecs, `getProgramAccounts` with memcmp filters, `SolanaError` decoding |
| Kit **RPC subscriptions** | `app/src/lib/hooks.ts` | Live circle and vault updates (`accountNotifications`) |
| **@solana-program/compute-budget** | `app/src/lib/budget.ts`, `supabase/functions/_shared/tx.ts` | Simulation-sized CU limits and priority fees for every transaction |
| **@solana-program/token** | app, Edge Functions, tests | `approve`/`revoke` (capped auto-pay), `transferChecked`, ATA derivation and creation, token decoding |
| **@solana-program/memo** | app, Edge Functions | SHA-256 of each agent decision on-chain; remittance receipts |
| **@solana-program/system** | scripts | Funding demo bots |
| **Solana Actions spec** (`@solana/actions-spec`) | `supabase/functions/actions` | Blinks: action cards, parameters, chained `post` callback, `completed` state |
| **Solana Pay** (transaction requests) | `app/src/components/invite.tsx`, same endpoint | "Family can pay this round" QR |
| **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) | `app/src/components/wallet.tsx` | Connect, sign, SIWS on any Android wallet |
| **Seeker Connect**, **@solana-mobile/skr-genesis-token** | app, `verify-seeker` | Seeker wallet and Genesis Token badge |
| **LiteSVM** | `program/tests/turn.ts` | 12 fast tests, including clock warps for deadlines and defaults |

## Integrations

| Integration | Where it runs | Status |
|---|---|---|
| Mobile Wallet Adapter connect + sign | `app/src/components/wallet.tsx` | Working (Fake Wallet on emulator) |
| Connect with Seeker | `app/src/components/wallet.tsx`, `app/src/app/onboarding.tsx` | Shown on devices with a certified Seeker wallet |
| Camera QR join (`turn://join?circle=…`) | `app/src/app/join.tsx`, `app/src/components/invite.tsx` | Working |
| Biometrics + confirm sheet before every signature | `app/src/components/confirm.tsx` | Working |
| Local push reminders (24 h / 1 h, in your language and time zone) | `app/src/lib/reminders.ts` | Working |
| Circle Agent: capped auto-pay, risk explainer, Memo decision log | `app/src/app/agent.tsx`, `app/src/app/join.tsx`, program `collect` | Working (on-chain) |
| Blinks (Solana Actions) + Solana Pay remittance | `supabase/functions/actions`, `app/src/components/invite.tsx` | Working: devnet E2E in `scripts/e2e-actions.ts` |
| Compute budget (simulated CU + priority fee) and live WebSocket updates | `app/src/lib/budget.ts`, `app/src/lib/hooks.ts` | Working |
| Supabase (profiles, badges, fx, agent log) | `supabase/` | Code ready; goes live when the project is linked |
| Firecrawl (invite scam check, exchange-rate monitoring) | `supabase/functions/scam-check`, `supabase/functions/fx-refresh` | Code ready; needs `FIRECRAWL_API_KEY` |
| ElevenLabs (spoken agent answers + voice reminders) | `supabase/functions/agent`, `supabase/functions/voice-reminder` | Code ready; needs `ELEVENLABS_API_KEY` |
| Claude (scam classifier, agent brain) | `supabase/functions/_shared/claude.ts` | Code ready; needs `ANTHROPIC_API_KEY` |

Not built: Pollar, NFC tap-to-pay, SKR reward, random and auction payout modes. The program rejects `Random`/`Auction` with `ModeNotSupported`. Reserve yield is roadmap only.

## Links
- Demo video: _(to be added)_
- Release APK: see [Releases](https://github.com/avishrakshe/Turn---Saving-Circle/releases)
