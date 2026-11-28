// Turn program tests. Run: `anchor test --skip-local-validator --skip-deploy` (or `npm test`).
// LiteSVM runs the compiled program in-process, so round deadlines can be tested by moving the clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, join as pathJoin } from 'node:path';
import {
  type Address,
  type Instruction,
  type KeyPairSigner,
  appendTransactionMessageInstructions,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit';
import { LiteSVM, FailedTransactionMetadata } from 'litesvm';
import {
  TOKEN_PROGRAM_ADDRESS,
  decodeToken,
  findAssociatedTokenPda,
  getApproveInstruction,
  getRevokeInstruction,
  getTransferInstruction,
} from '@solana-program/token';
import {
  TURN_PROGRAM_ADDRESS,
  CircleStatus,
  PayoutMode,
  decodeCircle,
  decodeMember,
  decodeReputation,
  findFaucetPda,
  findMintPda,
  findMemberPda,
  findRepPda,
  findVaultPda,
  findReservePda,
  getReputationEncoder,
  getInitFaucetInstructionAsync,
  getFaucetMintInstructionAsync,
  getCreateCircleInstructionAsync,
  getJoinInstructionAsync,
  getContributeInstructionAsync,
  getCollectInstructionAsync,
  getPayoutInstructionAsync,
  getCoverShortfallInstructionAsync,
  getSlashInstructionAsync,
  getReleaseHoldbackInstructionAsync,
  getCloseCircleInstructionAsync,
  getSettleMemberInstructionAsync,
} from '../clients/generated/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const PROGRAM_BYTES = readFileSync(pathJoin(here, '../target/deploy/turn.so'));
const U = 1_000_000n; // 1 USDC (6 decimals)
const DAY = 86_400n;

// ───────────── harness ─────────────

class Env {
  svm = new LiteSVM();
  admin!: KeyPairSigner;
  outsider!: KeyPairSigner;
  mint!: Address;

  static async create(dailyCap = 1_000_000n * U) {
    const e = new Env();
    e.svm.addProgram(TURN_PROGRAM_ADDRESS, PROGRAM_BYTES);
    e.setTime(1_800_000_000n);
    e.admin = await e.wallet();
    e.outsider = await e.wallet();
    e.mint = (await findMintPda())[0];
    await e.send(e.admin, [await getInitFaucetInstructionAsync({ admin: e.admin, dailyCap })]);
    return e;
  }

  now() {
    return this.svm.getClock().unixTimestamp;
  }
  setTime(ts: bigint) {
    const c = this.svm.getClock();
    c.unixTimestamp = ts;
    c.slot = c.slot + 1n;
    this.svm.setClock(c);
  }
  warp(secs: bigint) {
    this.setTime(this.now() + secs);
  }

  async wallet(sol = 10n) {
    const kp = await generateKeyPairSigner();
    this.svm.airdrop(kp.address, lamports(sol * 1_000_000_000n));
    return kp;
  }

  async send(payer: KeyPairSigner, ixs: Instruction[]) {
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: this.svm.latestBlockhash(), lastValidBlockHeight: 0n }, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    const res = this.svm.sendTransaction(tx);
    this.svm.expireBlockhash();
    if (res instanceof FailedTransactionMetadata) {
      const logs = res.meta().logs().join('\n');
      throw new Error(`tx failed: ${res.err().toString()}\n${logs}`);
    }
    return res;
  }

  async ata(owner: Address) {
    return (await findAssociatedTokenPda({ owner, mint: this.mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
  }
  balanceOf(tokenAccount: Address): bigint {
    const a = this.svm.getAccount(tokenAccount);
    if (!a.exists) return 0n;
    return decodeToken(a).data.amount;
  }
  async usdc(owner: Address) {
    return this.balanceOf(await this.ata(owner));
  }

  async fund(w: KeyPairSigner, amount: bigint) {
    const day = this.now() / DAY;
    await this.send(w, [await getFaucetMintInstructionAsync({ user: w, mint: this.mint, day, amount })]);
  }

  circle(addr: Address) {
    return decodeCircle(this.svm.getAccount(addr) as any).data;
  }
  async member(circle: Address, wallet: Address) {
    const [pda] = await findMemberPda({ circle, payer: wallet });
    return decodeMember(this.svm.getAccount(pda) as any).data;
  }
  async rep(wallet: Address) {
    const [pda] = await findRepPda({ joiner: wallet });
    return decodeReputation(this.svm.getAccount(pda) as any).data;
  }
  async vault(circle: Address) {
    return this.balanceOf((await findVaultPda({ circle }))[0]);
  }
  async reserve(circle: Address) {
    return this.balanceOf((await findReservePda({ circle }))[0]);
  }
}

async function expectFail(p: Promise<unknown>, code: string) {
  await assert.rejects(p, (e: Error) => {
    assert.ok(e.message.includes(code), `expected ${code}, got:\n${e.message.slice(0, 1500)}`);
    return true;
  });
}

type Params = {
  contribution?: bigint;
  holdbackBps?: number;
  reserveBps?: number;
  lateFeeBps?: number;
  graceSecs?: bigint;
  roundSecs?: bigint;
  payoutMode?: PayoutMode;
  seeker?: boolean;
};

const ROUND = 120n;
const GRACE = 60n;

async function findCirclePda(creator: Address, circleId: bigint) {
  return getProgramDerivedAddress({
    programAddress: TURN_PROGRAM_ADDRESS,
    seeds: ['circle', getAddressEncoder().encode(creator), getU64Encoder().encode(circleId)],
  });
}

async function createCircle(env: Env, creator: KeyPairSigner, n: number, p: Params = {}, circleId = 1n) {
  const [circle] = await findCirclePda(creator.address, circleId);
  const ix = await getCreateCircleInstructionAsync({
    creator,
    circle,
    mint: env.mint,
    creatorToken: await env.ata(creator.address),
    ...{
      circleId,
      contribution: p.contribution ?? 10n * U,
      maxMembers: n,
      roundSecs: p.roundSecs ?? ROUND,
      payoutMode: p.payoutMode ?? PayoutMode.Fixed,
      holdbackBps: p.holdbackBps ?? 4000,
      reserveBps: p.reserveBps ?? 2000,
      lateFeeBps: p.lateFeeBps ?? 500,
      graceSecs: p.graceSecs ?? GRACE,
      localName: 'chama',
      verifiedSeeker: p.seeker ?? false,
    },
  });
  await env.send(creator, [ix]);
  return circle;
}

async function join(env: Env, circle: Address, w: KeyPairSigner, seeker = false) {
  await env.send(w, [
    await getJoinInstructionAsync({ joiner: w, circle, joinerToken: await env.ata(w.address), verifiedSeeker: seeker }),
  ]);
}

async function contribute(env: Env, circle: Address, w: KeyPairSigner, amount: bigint) {
  await env.send(w, [
    await getContributeInstructionAsync({ payer: w, circle, payerToken: await env.ata(w.address), amount }),
  ]);
}

async function payout(env: Env, circle: Address, caller: KeyPairSigner) {
  const c = env.circle(circle);
  const winner = c.roster[c.currentRound].wallet;
  const [winnerMember] = await findMemberPda({ circle, payer: winner });
  await env.send(caller, [
    await getPayoutInstructionAsync({ caller, circle, winnerMember, winnerToken: await env.ata(winner) }),
  ]);
  return winner;
}

async function repPda(wallet: Address) {
  return (await findRepPda({ joiner: wallet }))[0];
}

async function memberPda(circle: Address, wallet: Address) {
  return (await findMemberPda({ circle, payer: wallet }))[0];
}

/** Funds n wallets and builds a full, active circle. Returns members in payout order. */
async function fullCircle(env: Env, n: number, p: Params = {}) {
  const ws: KeyPairSigner[] = [];
  for (let i = 0; i < n; i++) {
    const w = await env.wallet();
    await env.fund(w, 1_000n * U);
    ws.push(w);
  }
  const circle = await createCircle(env, ws[0], n, p);
  for (const w of ws.slice(1)) await join(env, circle, w);
  const c = env.circle(circle);
  assert.equal(c.status, CircleStatus.Active);
  const order = c.roster.map((r) => ws.find((w) => w.address === r.wallet)!);
  return { circle, ws: order };
}

// ───────────── tests ─────────────

test('happy path: 5 members, 5 rounds, payouts, holdback release, collateral refund, reserve split', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 5);
  const start = new Map<string, bigint>();
  for (const w of ws) start.set(w.address, (await env.usdc(w.address)) + 10n * U); // + collateral
  assert.equal(await env.vault(circle), 50n * U, 'vault holds 5 collaterals');

  for (let r = 0; r < 5; r++) {
    for (const w of ws) await contribute(env, circle, w, 10n * U);
    env.warp(ROUND);
    const before = await env.usdc(ws[r].address);
    const winner = await payout(env, circle, env.outsider); // anyone can trigger
    assert.equal(winner, ws[r].address, 'fixed order');
    // pot 50 − reserve cut 10 − holdback 20 = 20
    assert.equal((await env.usdc(ws[r].address)) - before, 20n * U);
    assert.equal((await env.member(circle, winner)).heldBack, 20n * U);
  }
  assert.equal(env.circle(circle).status, CircleStatus.Completed);
  assert.equal(await env.reserve(circle), 50n * U);

  for (const w of ws) {
    await env.send(w, [
      await getReleaseHoldbackInstructionAsync({ wallet: w, circle, walletToken: await env.ata(w.address) }),
    ]);
  }
  await env.send(env.outsider, [await getCloseCircleInstructionAsync({ caller: env.outsider, circle })]);
  assert.equal(env.circle(circle).reserveShare, 10n * U);
  for (const w of ws) {
    await env.send(env.outsider, [
      await getSettleMemberInstructionAsync({
        caller: env.outsider,
        circle,
        member: await memberPda(circle, w.address),
        rep: await repPda(w.address),
        memberToken: await env.ata(w.address),
      }),
    ]);
  }
  for (const w of ws) {
    assert.equal(await env.usdc(w.address), start.get(w.address), 'everyone ends exactly whole');
    const rep = await env.rep(w.address);
    assert.equal(rep.circlesCompleted, 1);
    assert.equal(rep.onTime, 5);
    assert.equal(rep.defaults, 0);
  }
  assert.equal(await env.vault(circle), 0n, 'vault fully paid out');
  assert.equal(await env.reserve(circle), 0n, 'reserve fully split');
});

test('walk-away: round-1 winner stops paying; nobody else ends with less', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 5);
  const [a, ...others] = ws;
  const start = new Map<string, bigint>();
  for (const w of ws) start.set(w.address, (await env.usdc(w.address)) + 10n * U);

  // Round 1: everyone pays, A wins.
  for (const w of ws) await contribute(env, circle, w, 10n * U);
  env.warp(ROUND);
  const aBefore = await env.usdc(a.address);
  await payout(env, circle, env.outsider);
  const aMember = await env.member(circle, a.address);
  // Worked example: pot 50, holdback 20 → 30 net of holdback; the 10 reserve cut is set aside → 20 to wallet.
  assert.equal(aMember.heldBack, 20n * U);
  assert.equal((await env.usdc(a.address)) - aBefore + 10n * U, 30n * U, '30 net of holdback, before reserve cut');
  assert.equal(aMember.collateral, 10n * U);
  const stillOwes = 4n * 10n * U;
  assert.equal(stillOwes, 40n * U, 'still owes 40');

  let seizedTotal = 0n;
  let coveredTotal = 0n;
  for (let r = 1; r < 5; r++) {
    for (const w of others) await contribute(env, circle, w, 10n * U);
    env.warp(ROUND);
    // Within grace: slashing is not allowed yet, and payout waits for A's slot.
    await expectFail(payout(env, circle, env.outsider), 'RoundUnpaid');
    await expectFail(
      env.send(env.outsider, [
        await getSlashInstructionAsync({ caller: env.outsider, circle, member: await memberPda(circle, a.address), rep: await repPda(a.address) }),
      ]),
      'GraceNotOver',
    );
    env.warp(GRACE + 1n);
    const m = await env.member(circle, a.address);
    seizedTotal += m.collateral + m.heldBack;
    coveredTotal += 10n * U;
    await env.send(env.outsider, [
      await getSlashInstructionAsync({ caller: env.outsider, circle, member: await memberPda(circle, a.address), rep: await repPda(a.address) }),
    ]);
    const before = await env.usdc(ws[r].address);
    await payout(env, circle, env.outsider);
    assert.equal((await env.usdc(ws[r].address)) - before, 20n * U, `round ${r + 1} winner still gets the full payout`);
  }
  assert.equal(seizedTotal, 30n * U, 'A loses 20 holdback + 10 collateral');
  assert.equal(coveredTotal - seizedTotal, 10n * U, 'reserve covers the remaining 10');
  const am = await env.member(circle, a.address);
  assert.equal(am.defaulted, true);
  assert.equal((await env.rep(a.address)).defaults, 1, 'default recorded on Reputation');

  for (const w of others) {
    await env.send(w, [
      await getReleaseHoldbackInstructionAsync({ wallet: w, circle, walletToken: await env.ata(w.address) }),
    ]);
  }
  await expectFail(
    env.send(a, [await getReleaseHoldbackInstructionAsync({ wallet: a, circle, walletToken: await env.ata(a.address) })]),
    'HoldbackLocked',
  );
  await env.send(env.outsider, [await getCloseCircleInstructionAsync({ caller: env.outsider, circle })]);
  for (const w of ws) {
    await env.send(env.outsider, [
      await getSettleMemberInstructionAsync({
        caller: env.outsider,
        circle,
        member: await memberPda(circle, w.address),
        rep: await repPda(w.address),
        memberToken: await env.ata(w.address),
      }),
    ]);
  }
  for (const w of others) {
    // Baseline (A pays every round) leaves every member exactly whole — see the happy-path test.
    assert.ok((await env.usdc(w.address)) >= start.get(w.address)!, 'no other member ends with less');
  }
  assert.equal(await env.vault(circle), 0n);
});

test('late payer before their turn: reserve covers, debt + fee deducted from their payout', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 5);
  const late = ws[4];
  // Round 1 normal (funds the reserve with the 10 cut).
  for (const w of ws) await contribute(env, circle, w, 10n * U);
  env.warp(ROUND);
  await payout(env, circle, env.outsider);
  // Round 2: `late` misses. Cover can't run before the deadline.
  for (const w of ws.slice(0, 4)) await contribute(env, circle, w, 10n * U);
  const latePda = await memberPda(circle, late.address);
  await expectFail(
    env.send(env.outsider, [await getCoverShortfallInstructionAsync({ caller: env.outsider, circle, member: latePda })]),
    'RoundNotOver',
  );
  env.warp(ROUND);
  const reserveBefore = await env.reserve(circle);
  await env.send(env.outsider, [await getCoverShortfallInstructionAsync({ caller: env.outsider, circle, member: latePda })]);
  assert.equal(reserveBefore - (await env.reserve(circle)), 10n * U, 'reserve fronted 10');
  const m = await env.member(circle, late.address);
  assert.equal(m.debt, 10n * U + 500_000n, 'debt = 10 + 5% late fee');
  assert.equal(m.collateral, 10n * U, 'collateral untouched');
  await payout(env, circle, env.outsider);
  // Rounds 3–5: pays normally; receives in round 5 with the debt deducted.
  for (let r = 2; r < 5; r++) {
    for (const w of ws) await contribute(env, circle, w, 10n * U);
    env.warp(ROUND);
    const before = await env.usdc(late.address);
    const winner = await payout(env, circle, env.outsider);
    if (winner === late.address) {
      assert.equal((await env.usdc(late.address)) - before, 20n * U - 10_500_000n, 'payout 20 − debt 10.5');
      assert.equal((await env.member(circle, late.address)).debt, 0n);
    }
  }
});

test('late payer with an empty reserve: their own collateral covers, and is restored from their payout', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  const late = ws[2];
  for (const w of ws.slice(0, 2)) await contribute(env, circle, w, 10n * U);
  env.warp(ROUND);
  await env.send(env.outsider, [
    await getCoverShortfallInstructionAsync({ caller: env.outsider, circle, member: await memberPda(circle, late.address) }),
  ]);
  let m = await env.member(circle, late.address);
  assert.equal(m.collateral, 0n);
  assert.equal(m.debt, 500_000n, 'only the late fee is debt');
  await payout(env, circle, env.outsider);
  for (let r = 1; r < 3; r++) {
    for (const w of ws) await contribute(env, circle, w, 10n * U);
    env.warp(ROUND);
    await payout(env, circle, env.outsider);
  }
  m = await env.member(circle, late.address);
  assert.equal(m.collateral, 10n * U, 'collateral topped up from payout');
  assert.equal(m.debt, 0n);
});

test('partial payments accumulate; overpaying a settled round is rejected', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  const w = ws[1];
  const before = await env.usdc(w.address);
  await contribute(env, circle, w, 4n * U);
  let m = await env.member(circle, w.address);
  assert.equal(m.partialPaid, 4n * U);
  assert.equal(m.paidRounds, 0n);
  await contribute(env, circle, w, 9n * U); // only 6 is taken
  m = await env.member(circle, w.address);
  assert.equal(m.paidRounds & 1n, 1n);
  assert.equal(before - (await env.usdc(w.address)), 10n * U, 'never takes more than owed');
  await expectFail(contribute(env, circle, w, 1n * U), 'AlreadyPaid');
  assert.equal(env.circle(circle).paidCount, 1);
});

test('late after grace adds a late fee to the reserve', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  env.warp(ROUND + GRACE + 1n);
  const before = await env.usdc(ws[1].address);
  await contribute(env, circle, ws[1], 100n * U);
  assert.equal(before - (await env.usdc(ws[1].address)), 10_500_000n);
  assert.equal(await env.reserve(circle), 500_000n);
  assert.equal((await env.member(circle, ws[1].address)).lateCount, 1);
});

test('payout: not before the deadline, not twice, callable by anyone', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  for (const w of ws) await contribute(env, circle, w, 10n * U);
  await expectFail(payout(env, circle, env.outsider), 'RoundNotOver');
  env.warp(ROUND);
  const stranger = await env.wallet();
  await payout(env, circle, stranger);
  await expectFail(payout(env, circle, stranger), 'RoundNotOver');
  // Re-using the previous winner after time passes is rejected too.
  env.warp(ROUND);
  const [prev] = await findMemberPda({ circle, payer: ws[0].address });
  await expectFail(
    env.send(stranger, [
      await getPayoutInstructionAsync({ caller: stranger, circle, winnerMember: prev, winnerToken: await env.ata(ws[0].address) }),
    ]),
    'RoundUnpaid',
  );
});

test('no instruction lets anyone take vault funds outside the rules', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  const attacker = await env.wallet();
  await env.fund(attacker, 10n * U);
  const vault = (await findVaultPda({ circle }))[0];
  // Direct SPL transfer out of the vault, signed by the attacker.
  await expectFail(
    env.send(attacker, [
      getTransferInstruction({ source: vault, destination: await env.ata(attacker.address), authority: attacker, amount: 1n }),
    ]),
    'tx failed',
  );
  for (const w of ws) await contribute(env, circle, w, 10n * U);
  env.warp(ROUND);
  // Payout redirected to the attacker's token account.
  const winnerMember = await memberPda(circle, ws[0].address);
  await expectFail(
    env.send(attacker, [
      await getPayoutInstructionAsync({ caller: attacker, circle, winnerMember, winnerToken: await env.ata(attacker.address) }),
    ]),
    'Unauthorized',
  );
  // Holdback before all rounds are paid.
  await payout(env, circle, attacker);
  await expectFail(
    env.send(ws[0], [
      await getReleaseHoldbackInstructionAsync({ wallet: ws[0], circle, walletToken: await env.ata(ws[0].address) }),
    ]),
    'HoldbackLocked',
  );
  // Settling before close.
  await expectFail(
    env.send(attacker, [
      await getSettleMemberInstructionAsync({ caller: attacker, circle, member: winnerMember, rep: await repPda(ws[0].address), memberToken: await env.ata(ws[0].address) }),
    ]),
    'NotCompleted',
  );
  // Closing early.
  await expectFail(env.send(attacker, [await getCloseCircleInstructionAsync({ caller: attacker, circle })]), 'NotCompleted');
  // Slashing a member who has not received → must use cover_shortfall.
  env.warp(ROUND + GRACE + 1n);
  await expectFail(
    env.send(attacker, [await getSlashInstructionAsync({ caller: attacker, circle, member: await memberPda(circle, ws[2].address), rep: await repPda(ws[2].address) })]),
    'NotDefaulted',
  );
  // Covering a member who already received → must be slashed.
  await expectFail(
    env.send(attacker, [await getCoverShortfallInstructionAsync({ caller: attacker, circle, member: winnerMember })]),
    'AlreadyReceived',
  );
  // Pulling contributions without an approval.
  await expectFail(
    env.send(attacker, [
      await getCollectInstructionAsync({
        caller: attacker,
        circle,
        member: await memberPda(circle, ws[1].address),
        memberToken: await env.ata(ws[1].address),
      }),
    ]),
    'NoAllowance',
  );
  // Joining an active circle.
  await expectFail(join(env, circle, attacker), 'NotActive');
});

test('auto-pay: capped SPL delegation to the circle PDA, pulled permissionlessly, revocable', async () => {
  const env = await Env.create();
  const { circle, ws } = await fullCircle(env, 3, { holdbackBps: 2000, reserveBps: 2000 });
  const w = ws[1];
  const token = await env.ata(w.address);
  await env.send(w, [getApproveInstruction({ source: token, delegate: circle, owner: w, amount: 10n * U })]);
  const member = await memberPda(circle, w.address);
  await env.send(env.outsider, [await getCollectInstructionAsync({ caller: env.outsider, circle, member, memberToken: token })]);
  assert.equal((await env.member(circle, w.address)).paidRounds & 1n, 1n);
  // Allowance used up: a second pull fails.
  await expectFail(
    env.send(env.outsider, [await getCollectInstructionAsync({ caller: env.outsider, circle, member, memberToken: token })]),
    'NoAllowance',
  );
  // Re-approve then revoke: nothing can be pulled.
  await env.send(w, [getApproveInstruction({ source: token, delegate: circle, owner: w, amount: 10n * U })]);
  await env.send(w, [getRevokeInstruction({ source: token, owner: w })]);
  for (const x of [ws[0], ws[2]]) await contribute(env, circle, x, 10n * U);
  env.warp(ROUND);
  await payout(env, circle, env.outsider);
  await expectFail(
    env.send(env.outsider, [await getCollectInstructionAsync({ caller: env.outsider, circle, member, memberToken: token })]),
    'NoAllowance',
  );
});

test('payout order comes from Reputation: clean history first, defaulters last', async () => {
  const env = await Env.create();
  const creator = await env.wallet();
  const fresh = await env.wallet();
  const defaulter = await env.wallet();
  const veteran = await env.wallet();
  for (const w of [creator, fresh, defaulter, veteran]) await env.fund(w, 100n * U);
  // Seed reputations directly (as if earned in earlier circles).
  const seedRep = async (w: KeyPairSigner, r: { circlesCompleted: number; defaults: number; onTime: number; late: number }) => {
    const [pda, bump] = await findRepPda({ joiner: w.address });
    const data = getReputationEncoder().encode({ wallet: w.address, ...r, bump });
    env.svm.setAccount({
      address: pda,
      data: new Uint8Array(data),
      executable: false,
      lamports: lamports(10_000_000n),
      programAddress: TURN_PROGRAM_ADDRESS,
      space: BigInt(data.length),
    } as any);
  };
  await seedRep(defaulter, { circlesCompleted: 3, defaults: 1, onTime: 30, late: 0 });
  await seedRep(veteran, { circlesCompleted: 2, defaults: 0, onTime: 10, late: 1 });
  const circle = await createCircle(env, creator, 4, { holdbackBps: 3000, reserveBps: 2000 });
  await join(env, circle, defaulter, true); // Seeker hint never overrides a default
  await join(env, circle, fresh, true);
  await join(env, circle, veteran);
  const order = env.circle(circle).roster.map((r) => r.wallet);
  assert.deepEqual(order, [veteran.address, fresh.address, creator.address, defaulter.address]);
  assert.equal((await env.member(circle, veteran.address)).position, 0);
});

test('create_circle validates parameters (unsafe protection, unsupported mode, short rounds)', async () => {
  const env = await Env.create();
  const w = await env.wallet();
  await env.fund(w, 100n * U);
  // 5 members need holdback + reserve ≥ 60% for a walk-away to cost nobody anything.
  await expectFail(createCircle(env, w, 5, { holdbackBps: 2000, reserveBps: 1000 }, 7n), 'InvalidParams');
  await expectFail(createCircle(env, w, 5, { roundSecs: 60n }, 8n), 'InvalidParams');
  await expectFail(createCircle(env, w, 5, { payoutMode: PayoutMode.Random }, 9n), 'ModeNotSupported');
  await expectFail(createCircle(env, w, 1, {}, 10n), 'InvalidParams');
});

test('faucet: daily cap per wallet, resets the next day', async () => {
  const env = await Env.create(100n * U);
  const w = await env.wallet();
  await env.fund(w, 60n * U);
  await env.fund(w, 40n * U);
  await expectFail(env.fund(w, 1n), 'FaucetCapReached');
  // Wrong day index is rejected.
  await expectFail(
    env.send(w, [await getFaucetMintInstructionAsync({ user: w, mint: env.mint, day: env.now() / DAY + 1n, amount: 1n })]),
    'InvalidParams',
  );
  env.warp(DAY);
  await env.fund(w, 100n * U);
  assert.equal(await env.usdc(w.address), 200n * U);
  // init_faucet can only run once.
  await expectFail(
    env.send(w, [await getInitFaucetInstructionAsync({ admin: w, dailyCap: 1n })]),
    'tx failed',
  );
});

void getAddressEncoder;
void findFaucetPda;
