<p align="center">
  <img src="site/banner.png" alt="Turn: Save together, take turns. Savings circles on Solana." width="100%" />
</p>

<p align="center">
  <b>The world's oldest savings system, now borderless.</b><br/>
  A savings circle app where a Solana program holds the pot, not a person.
</p>

<p align="center">
  <a href="https://explorer.solana.com/address/CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L?cluster=devnet"><img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet-14F195?logo=solana&logoColor=white" /></a>
  <img alt="Anchor 1.0" src="https://img.shields.io/badge/Anchor-1.0-1F5A4B" />
  <img alt="Android" src="https://img.shields.io/badge/Android-APK-3DDC84?logo=android&logoColor=white" />
  <img alt="Tests" src="https://img.shields.io/badge/LiteSVM%20tests-12%20passing-1F5A4B" />
  <img alt="Test USDC only" src="https://img.shields.io/badge/money-test%20USDC%20only-F2A93B" />
</p>

<p align="center">
  <a href="https://turn-savings-circle.vercel.app"><b>Website</b></a> ·
  <a href="https://turn-savings-circle.vercel.app/try"><b>Try it in your browser</b></a> ·
  <a href="https://turn-apk.vercel.app/turn.apk"><b>Download the Android app</b></a> ·
  <a href="https://github.com/avishrakshe/Turn---Saving-Circle/releases"><b>Releases</b></a>
</p>

---

## Contents

- [What is Turn?](#what-is-turn)
- [Screenshots](#screenshots)
- [How a round works](#how-a-round-works)
- [Default protection](#default-protection)
- [Features](#features)
- [Try it](#try-it)
- [On-chain](#on-chain)
- [Architecture](#architecture)
- [Solana SDKs used](#solana-sdks-used)
- [Verified on devnet](#verified-on-devnet)
- [Development](#development)
- [Repository layout](#repository-layout)
- [Status and roadmap](#status-and-roadmap)

---

## What is Turn?

Hundreds of millions of people save in **rotating savings circles**: a *chama* in Kenya, a *tanda* in Mexico, a *committee* in India, a *susu* in Ghana, a *hui* in China. Everyone puts in the same amount each round, and one member takes the whole pot, until everyone has had a turn. Early members get an **interest-free advance**; later members get **disciplined saving**. No bank, no interest.

Circles break when members **live in different countries**, **use different currencies**, or when **the one person holding the cash disappears**.

**Turn** keeps the tradition and removes the trust problem. It works for family, friends, coworkers or a community spread across the world:

- **A Solana program holds the pot.** Members pay USDC into a program-owned vault. Nobody can withdraw outside the rules.
- **Anyone can run the circle.** When a round ends, any member taps *Run the circle* and the program pays whoever's turn it is. No organiser needed.
- **Walk-aways are covered.** Collateral, a held-back share of each payout and a shared reserve make sure everyone else is still paid in full.
- **Borderless by design.** Amounts appear in your own currency, reminders arrive in your own language, and family abroad can pay your share with Solana Pay.

> Hackathon build on **Solana devnet** with **test USDC** from the program's own faucet. No real money is involved.

---

## Screenshots

<p align="center">
  <img src="site/screens/home.png" alt="Home: balance, quick actions, circles" width="30%" />
  &nbsp;
  <img src="site/screens/circle.png" alt="Circle: members on a ring, whose turn it is in orange" width="30%" />
  &nbsp;
  <img src="site/screens/run.png" alt="Confirm before signing: Run the circle, with walk-away protection" width="30%" />
</p>
<p align="center"><sub>Home · a circle (the member whose turn it is shows in orange) · check-before-you-sign sheet for <i>Run the circle</i></sub></p>

---

## How a round works

4 members × 10 USDC = a **40 USDC pot** each round. Over 4 rounds, everyone pays 40 and receives the pot once.

```mermaid
sequenceDiagram
    autonumber
    participant M as Members (any country)
    participant V as Circle vault (program-owned)
    participant P as turn program
    participant W as This round's member
    M->>V: pay 10 USDC each (or auto-pay via SPL delegation)
    Note over V: 40 USDC held by the program, not a person
    M->>P: anyone taps "Run the circle" after the deadline
    P->>W: 20 USDC now
    P->>V: 12 USDC held back until W has paid every round
    P->>V: 8 USDC to the shared reserve
    Note over P: next round, next member, until everyone has had the pot
```

On your turn you receive **20 USDC immediately**, **12 USDC** once you have paid every round, and at the end your **10 USDC collateral** plus your **share of the reserve**. The app shows all of this in a **"Your pot" card and payout schedule**: which round, when, and how much arrives when.

---

## Default protection

The classic way circles die: someone takes the pot early, then stops paying. On Turn:

1. After the deadline plus a grace period, anyone can call **`slash`**.
2. The defaulter's **collateral and held-back share are seized** into the reserve.
3. The **reserve covers** the missing payment, so **the next member is still paid in full**.
4. The default is written to the member's **non-transferable on-chain `Reputation`**. Defaulters always go last next time.
5. At the end, the unused reserve is **split among members who never defaulted**.

`create_circle` refuses any circle that can't survive a first-round walk-away:

```rust
// program/programs/turn/src/lib.rs
require!(secured * n >= BPS * n.saturating_sub(2), TurnError::InvalidParams);
```

---

## Features

| | |
|---|---|
| **Create or join with a QR code** | Pick an amount, members and round length; share a QR or `turn://join` link. |
| **Your currency, your language** | Amounts in KES, INR, MXN, GBP, AED and more; reminders in English, Spanish, Swahili, Hindi, Tagalog and Arabic. |
| **Check before you sign** | Every transaction shows what it does, the amount and where money goes, then asks for your fingerprint. Your phone only signs. |
| **Your pot and payout schedule** | See exactly which round is yours, when it pays out, and what arrives when. |
| **Activity** | A full transaction history read from the chain: payments, auto-pay pulls, payouts, refunds, by circle, with Explorer links. |
| **Capped auto-pay** | An SPL Token `approve` to the circle PDA for exactly N rounds. Revocable anytime. |
| **Family can pay for you** | A Solana Pay QR: a relative scans it with any wallet and your share lands in the circle in one transaction. |
| **Blinks** | Join, pay or run any circle from a browser link with a Wallet Standard wallet. |
| **Circle Agent** | Auto-pay, a risk explainer before joining, and a chat assistant. Every agent decision is SHA-256 hashed and written on-chain with SPL Memo. |
| **Scam check** | Paste an invite: linked pages are scraped with Firecrawl and checked for Ponzi patterns. |
| **Seeker ready** | Mobile Wallet Adapter, *Connect with Seeker*, and a Verified Seeker badge via the Genesis Token. |

---

## Try it

**In a browser (no install):** open **[turn-savings-circle.vercel.app/try](https://turn-savings-circle.vercel.app/try)** with Phantom or Solflare set to **devnet**, then get test USDC, join the live circle, pay, or run the payout. Every button is a real devnet transaction.

**On Android:**

1. **[Download the APK](https://turn-apk.vercel.app/turn.apk)** (also on [Releases](https://github.com/avishrakshe/Turn---Saving-Circle/releases)) and allow installs from your browser.
2. Install a Mobile Wallet Adapter wallet (Jupiter, Solflare or Phantom) and switch it to **devnet**. On a Seeker, *Connect with Seeker* appears automatically.
3. Open Turn, connect, and tap **Add funds** for devnet SOL and **500 test USDC**.
4. Join the **live demo circle** from *Open circles you can join*. Its bot members pay automatically.
5. Pay your round, wait for the 2-minute deadline, and tap **Run the circle**. Check **Activity** and **Your pot** to follow your money.

---

## On-chain

| | Devnet address |
|---|---|
| Program `turn` | [`CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L`](https://explorer.solana.com/address/CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L?cluster=devnet) |
| Test USDC mint (PDA `["usdc"]`, 6 decimals) | [`G5sUtSQXPMuEa47yQRmGZFQmuogDer3CjvKiTTFvDkcr`](https://explorer.solana.com/address/G5sUtSQXPMuEa47yQRmGZFQmuogDer3CjvKiTTFvDkcr?cluster=devnet) |
| Faucet state (PDA `["faucet"]`) | [`7yJ6Q4BFJoGxMxa85FGvjFLqneTcezN63ZDakzkVHm3e`](https://explorer.solana.com/address/7yJ6Q4BFJoGxMxa85FGvjFLqneTcezN63ZDakzkVHm3e?cluster=devnet) |

**Accounts (PDAs):** `Circle ["circle", creator, id]` · `Vault ["vault", circle]` and `Reserve ["reserve", circle]` (token accounts owned by the circle PDA) · `Member ["member", circle, wallet]` · `Reputation ["rep", wallet]` (non-transferable) · `FaucetState ["faucet"]` · `FaucetClaim ["claim", wallet, day]`.

**Instructions:** `init_faucet` · `faucet_mint` (daily cap) · `create_circle` · `join` · `contribute` (partial payments, late fee after grace) · `collect` (auto-pay) · `payout` (permissionless) · `cover_shortfall` · `slash` · `release_holdback` · `close_circle` · `settle_member`.

Money leaves the vault and reserve only through `payout`, `release_holdback`, `cover_shortfall` / `slash` (vault ↔ reserve) and `settle_member`. All arithmetic is checked and every deadline comes from `Clock`.

---

## Architecture

```mermaid
flowchart LR
    subgraph Phone["Android app (Expo / React Native)"]
      UI["Screens: Home · Circle · Activity · Agent"]
      MWA["Mobile Wallet Adapter / Seeker Connect"]
    end
    subgraph Web["Website (Vercel)"]
      TRY["/try: Solana Actions client"]
    end
    subgraph SB["Supabase Edge Functions"]
      ACT["actions: Blinks + Solana Pay"]
      AG["agent · verify-seeker · scam-check · fx-refresh"]
    end
    P[("turn program<br/>Solana devnet")]
    UI -->|"build + simulate tx"| MWA
    MWA -->|"wallet signs, app sends"| P
    TRY --> ACT
    ACT -->|"unsigned tx"| TRY
    AG -->|"read state (Codama)"| P
    UI -. "optional" .-> AG
```

- **The phone only signs.** Every transaction is simulated first (compute-unit limit sized from the simulation plus a priority fee), signed by the wallet, then sent to devnet by the app.
- **Supabase never holds funds or keys.** API keys live in Supabase secrets.
- **One generated client everywhere.** Codama emits the same typed `@solana/kit` client for Node (tests, scripts), React Native (app) and Deno (Edge Functions).

---

## Solana SDKs used

| Library | Where | What for |
|---|---|---|
| **Anchor 1.0** + **anchor-spl** | `program/` | The `turn` program: PDAs, checked math, `Clock` deadlines, program-owned vault and reserve, CPI into SPL Token and ATA |
| **Codama** | `program/codama.ts` | One typed Kit client generated from the IDL for Node, React Native and Deno |
| **@solana/kit 8** | everywhere | RPC, transaction messages, signers, codecs, `getProgramAccounts` filters, `SolanaError` decoding |
| Kit **RPC subscriptions** | `app/src/lib/hooks.ts` | Live circle and vault updates (`accountNotifications`) |
| **@solana-program/compute-budget** | `app/src/lib/budget.ts`, `supabase/functions/_shared/tx.ts` | Simulation-sized compute limits and priority fees |
| **@solana-program/token** | app, Edge Functions, tests | Capped auto-pay (`approve` / `revoke`), `transferChecked`, ATAs |
| **@solana-program/memo** | app, Edge Functions | On-chain hashes of agent decisions; remittance receipts |
| **Solana Actions** (`@solana/actions-spec`) | `supabase/functions/actions` | Blinks: action cards, parameters, chained callbacks |
| **Solana Pay** | `app/src/components/invite.tsx` | "Family can pay this round" transaction-request QR |
| **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) | `app/src/components/wallet.tsx` | Connect, sign, Sign In With Solana on any Android wallet |
| **Seeker Connect**, **@solana-mobile/skr-genesis-token** | app, `supabase/functions/verify-seeker` | Seeker wallet and Genesis Token badge |
| **LiteSVM** | `program/tests/turn.ts` | 12 fast program tests, including clock warps for deadlines and defaults |

---

## Verified on devnet

End-to-end on a real phone (Android, Jupiter wallet) with real devnet transactions:

- A full **4-member, 4-round circle** ran from join to settlement: payments, late fees, auto-pay pulls and a payout every round.
- **Walk-away protection** triggered for real: a member who took the pot stopped paying, their collateral and holdback were seized, the reserve covered them, and the next member was paid in full.
- **Accounting balanced to the cent:** wallets + vault + reserve stayed equal to the 800 USDC that entered the circle, and the honest member received pot, holdback, collateral and the leftover reserve.
- `scripts/e2e-actions.ts` runs the Blinks / Solana Pay flow on devnet: joins, remittances with and without auto-collect, payments, refusals and the payout after the deadline.

---

## Development

<details>
<summary><b>Program</b> (WSL/Linux, Anchor 1.0.2, Solana CLI 3.1.x)</summary>

```bash
cd program
npm install
anchor build
npx tsx codama.ts                                   # regenerate the Kit client (program, app, supabase)
anchor test --skip-local-validator --skip-deploy   # LiteSVM, 12 tests
anchor deploy --provider.cluster devnet
```
</details>

<details>
<summary><b>App</b> (Expo / React Native, Android)</summary>

```bash
cd app
npm install
npm run android                                   # development build (Expo Go cannot load MWA)
npx expo prebuild -p android && cd android && ./gradlew assembleRelease   # release APK
```
Set `EXPO_PUBLIC_RPC_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` at build time. Without the Supabase values, backend features are hidden rather than faked. Release APKs are built by `.github/workflows/release-apk.yml` on every `v*` tag.
</details>

<details>
<summary><b>Demo circles and keeper</b></summary>

```bash
cd scripts && npm install
npm run init-faucet   # once
npm run demo          # 2 demo circles with bot members (one walks away, to show the protection)
npm run agents        # a circle whose bot members pay every round (clean full cycle)
npm run keeper        # runs the permissionless steps every 15 s
npm run e2e:actions   # devnet end-to-end test of the Blinks / Solana Pay endpoint
```
</details>

<details>
<summary><b>Supabase</b></summary>

```bash
supabase link --project-ref <ref>
supabase db push
supabase functions deploy actions --no-verify-jwt   # public Blinks / Solana Pay endpoint
supabase functions deploy verify-seeker scam-check fx-refresh agent voice-reminder
supabase secrets set ANTHROPIC_API_KEY=… FIRECRAWL_API_KEY=… SOLANA_MAINNET_RPC_URL=…
# optional: ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, DEVNET_RPC_URL, FX_SOURCE_URL
```
</details>

<details>
<summary><b>Website</b></summary>

Static site in `site/` (landing page and the `/try` Solana Actions client), deployed on Vercel from this repo.
</details>

---

## Repository layout

```
program/    Anchor workspace: programs/turn (Rust), tests/turn.ts (LiteSVM), codama.ts (client generation)
app/        Android app (Expo / React Native): src/app (screens), src/components, src/lib, src/generated
supabase/   migrations (tables + RLS) and Edge Functions (actions, agent, verify-seeker, scam-check, fx-refresh, voice-reminder)
scripts/    demo circles, keeper, devnet end-to-end test
site/       website and the /try browser demo (Vercel)
```

---

## Status and roadmap

| Integration | Status |
|---|---|
| Program, auto-pay, default protection, reputation | Working on devnet |
| Android app (MWA, Seeker Connect, QR, biometrics, reminders, Activity) | Working |
| Blinks and Solana Pay endpoint, `/try` browser demo | Working |
| Exchange rates (Firecrawl) | Working |
| Circle Agent chat and invite scam check (Claude) | Code complete; needs Anthropic API credits |
| Voice answers and voice reminders (ElevenLabs) | Code complete; needs an ElevenLabs key (text-only meanwhile) |

**Roadmap:** yield on idle reserve balances, auction and random payout modes (the program currently rejects them with `ModeNotSupported`), and mainnet USDC.

<p align="center"><sub>Built on Solana · Save together, take turns.</sub></p>
