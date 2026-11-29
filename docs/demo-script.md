# Turn: demo video script (2 min 50 s)

**The story:** one family, three countries, one savings circle. The viewer should feel the problem before seeing the product, then watch real Solana transactions solve it.

**Cast:** Wanjiru in Nairobi (the organiser), her brother Daniel in London, and cousin Amina in Dubai. In the demo, the three bots are the relatives and you are Wanjiru's phone.

**Before recording:**
- Run `npm run demo` in `scripts/` to create fresh demo circles.
- Phone on a stable network, Phantom in Testnet Mode set to Devnet.
- Test funds already in the wallet.
- Screen recorder on, notifications muted.
- Open https://turn-savings-circle.vercel.app in a second tab for the closing shot.

---

### 0:00–0:20 · The hook (problem)
**On screen:** black, then a slow fade to an old photo-style frame of hands passing cash around a table, or simple text cards.

**Voice-over:**
> "Every month, my mother puts 10,000 shillings into a tin with her friends. One of them takes the whole pot, and next month it's someone else's turn. In Kenya it's a *chama*. In Mexico, a *tanda*. In India, a *committee*. Hundreds of millions of people save this way."
>
> "But my family isn't around one table any more. I'm in Nairobi, my brother's in London, my cousin's in Dubai. Different countries, different currencies, and one person holding everyone's cash. That's how circles die."

### 0:20–0:35 · The promise
**On screen:** the Turn app opens: logo, "Save together, take turns." Then the Home screen with the balance and the four round buttons.

**Voice-over:**
> "This is **Turn**. The world's oldest savings system, now borderless. A Solana program holds the pot, not a person."

### 0:35–1:05 · Start a circle (Create + invite)
**On screen:** tap **Create**. Choose *chama*, 10 USDC, 4 members, 2-minute demo rounds. Point at the protection card. Tap **Create**, show the confirm sheet (amount, where the money goes), then fingerprint, then the wallet approves. The invite QR appears.

**Voice-over:**
> "I create our chama: 10 USDC each round, four of us. Before anything is signed, Turn shows exactly where the money goes, and asks for my fingerprint. My phone only signs; the money sits in a program-owned vault on Solana."
>
> "Every member locks one contribution as collateral. Remember that, it matters in a minute."

*(If short on time: open the live demo circle from Home instead, and show it filling up with members.)*

### 1:05–1:30 · Everyone pays, in their own world
**On screen:** the circle screen and its ring of members. One by one the dots turn green as the relatives' auto-payments arrive. Tap **Pay**, approve, and your dot turns green. Briefly show Settings, switching to KES, then a reminder notification.

**Voice-over:**
> "Daniel pays from London, Amina from Dubai. They turned on **auto-pay**: a capped SPL allowance to the circle, exactly one contribution per round, revocable anytime. I see everything in shillings, and reminders come in Swahili."

### 1:30–1:55 · The turn (payout)
**On screen:** the countdown hits zero and the **Run the circle** button appears. Tap it and approve. The pot moves to the orange dot. Open Solana Explorer and show the transaction.

**Voice-over:**
> "When the round ends, anyone can press **Run the circle**. No organiser, no trust. The program pays the pot to whoever's turn it is, and every step is a real Solana transaction you can verify."

### 1:55–2:25 · The walk-away (why Solana)
**On screen:** next round. The bot that already received the pot stops paying. After the grace period, tap **Run the circle**: collateral and holdback are seized, the reserve covers the rest, and the next member is **still paid in full**. That member's Reputation now shows the default.

**Voice-over:**
> "Here's what kills real circles: someone takes the pot and disappears. On Turn, their collateral and held-back share are seized, a shared reserve covers the rest, and the next person is still paid in full. The default is written to their on-chain reputation, so next time they go last."

### 2:25–2:45 · Family abroad can pay for you (Solana Pay + Blinks)
**On screen:** the "Family can pay this round" QR card, then Share. Cut to the website's **Try it in your browser** page, connect, and press "Pay a family member's round".

**Voice-over:**
> "And if I'm short this month, my brother scans this Solana Pay code and pays my share. It lands straight in the circle, in one transaction. Anyone can even join or pay from a link in their browser, with Solana Actions."

### 2:45–2:50 · Close
**On screen:** the website hero with the program address and "Download for Android".

**Voice-over:**
> "Turn. Save together, take turns, from anywhere. Live on Solana devnet, open source, Android app in the description."

---

## Shot checklist
- [ ] Home: balance and round buttons
- [ ] Create: confirm sheet and fingerprint
- [ ] Circle ring filling up, then Pay
- [ ] Run the circle, then Explorer transaction
- [ ] Walk-away covered (round 2)
- [ ] Family-pay QR and the browser `/try` page
- [ ] Website closing shot

## One-line pitch (for the submission form)
Turn is a savings circle (chama, tanda, committee) on Solana: a program holds the pot instead of a person, families pay in USDC from any country, a defaulter's collateral and a shared reserve keep everyone else whole, and relatives can pay your share with Solana Pay or a Blink.
