//! Turn — a savings circle (ROSCA) on Solana.
//!
//! Money only leaves the circle's vault/reserve through `payout`, `release_holdback`,
//! `slash`/`cover_shortfall` (vault <-> reserve) and `settle_member` after `close_circle`.
//! Every amount is checked arithmetic; every deadline comes from `Clock`.
#![allow(unexpected_cfgs)]
#![allow(deprecated)]

pub mod error;
pub mod state;

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

pub use error::TurnError;
pub use state::*;

declare_id!("CsFESHHhMAm9snaR8xkZb3G4GWa54GvLxrLApexNgB9L");

macro_rules! circle_seeds {
    ($circle:expr, $id:ident, $bump:ident) => {
        let $id = $circle.circle_id.to_le_bytes();
        let $bump = [$circle.bump];
    };
}

fn bps(amount: u64, bps: u16) -> Result<u64> {
    let v = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or(TurnError::Overflow)?
        / (BPS as u128);
    u64::try_from(v).map_err(|_| TurnError::Overflow.into())
}

fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or(TurnError::Overflow.into())
}

fn sub(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b).ok_or(TurnError::Overflow.into())
}

/// Applies a payment of up to `amount` from a member: first to the current round (principal to the
/// vault, late fee to the reserve), then any excess to outstanding debt (to the reserve).
/// Returns (to_vault, to_reserve). Never takes more than is owed.
fn apply_payment(circle: &mut Circle, member: &mut Member, amount: u64, now: i64) -> Result<(u64, u64)> {
    let r = circle.current_round;
    if member.partial_round != r {
        member.partial_round = r;
        member.partial_paid = 0;
    }
    let mut remaining = amount;
    let mut to_vault = 0u64;
    let mut to_reserve = 0u64;

    if !member.has_paid(r) && remaining > 0 {
        let late_after = circle
            .deadline()
            .checked_add(circle.grace_secs)
            .ok_or(TurnError::Overflow)?;
        let fee = if now > late_after { bps(circle.contribution, circle.late_fee_bps)? } else { 0 };
        let owed_total = add(circle.contribution, fee)?;
        let owed = owed_total.saturating_sub(member.partial_paid);
        let pay = remaining.min(owed);
        let principal_left = circle.contribution.saturating_sub(member.partial_paid);
        let principal = pay.min(principal_left);
        to_vault = add(to_vault, principal)?;
        to_reserve = add(to_reserve, sub(pay, principal)?)?;
        member.partial_paid = add(member.partial_paid, pay)?;
        remaining = sub(remaining, pay)?;
        if member.partial_paid >= owed_total {
            mark_round_satisfied(circle, member, now <= circle.deadline())?;
        }
    }

    let to_debt = remaining.min(member.debt);
    member.debt = sub(member.debt, to_debt)?;
    to_reserve = add(to_reserve, to_debt)?;

    require!(to_vault > 0 || to_reserve > 0, TurnError::AlreadyPaid);
    Ok((to_vault, to_reserve))
}

fn mark_round_satisfied(circle: &mut Circle, member: &mut Member, on_time: bool) -> Result<()> {
    member.mark_paid(circle.current_round);
    circle.paid_count = circle.paid_count.checked_add(1).ok_or(TurnError::Overflow)?;
    if on_time {
        member.on_time_count = member.on_time_count.saturating_add(1);
    } else {
        member.late_count = member.late_count.saturating_add(1);
    }
    Ok(())
}

fn transfer_signed<'info>(
    from: AccountInfo<'info>,
    to: AccountInfo<'info>,
    authority: AccountInfo<'info>,
    seeds: &[&[u8]],
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let signer: &[&[&[u8]]] = &[seeds];
    token::transfer(
        CpiContext::new_with_signer(Token::id(), Transfer { from, to, authority }, signer),
        amount,
    )
}

fn transfer_user<'info>(
    from: AccountInfo<'info>,
    to: AccountInfo<'info>,
    authority: AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token::transfer(CpiContext::new(Token::id(), Transfer { from, to, authority }), amount)
}

#[program]
pub mod turn {
    use super::*;

    /// Devnet only: creates the test USDC mint (6 decimals) whose mint authority is the faucet PDA.
    /// The first caller becomes the faucet admin; it can only run once.
    pub fn init_faucet(ctx: Context<InitFaucet>, daily_cap: u64) -> Result<()> {
        require!(daily_cap > 0, TurnError::InvalidParams);
        let f = &mut ctx.accounts.faucet;
        f.admin = ctx.accounts.admin.key();
        f.mint = ctx.accounts.mint.key();
        f.daily_cap = daily_cap;
        f.bump = ctx.bumps.faucet;
        f.mint_bump = ctx.bumps.mint;
        Ok(())
    }

    /// Mints test USDC to the caller, up to `daily_cap` per wallet per UTC day.
    pub fn faucet_mint(ctx: Context<FaucetMint>, day: u64, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(day == (now / SECONDS_PER_DAY) as u64, TurnError::InvalidParams);
        require!(amount > 0, TurnError::InvalidParams);
        let claim = &mut ctx.accounts.claim;
        if claim.wallet == Pubkey::default() {
            claim.wallet = ctx.accounts.user.key();
            claim.day = day;
            claim.bump = ctx.bumps.claim;
        }
        let total = add(claim.claimed, amount)?;
        require!(total <= ctx.accounts.faucet.daily_cap, TurnError::FaucetCapReached);
        claim.claimed = total;

        let bump = [ctx.accounts.faucet.bump];
        let seeds: &[&[u8]] = &[b"faucet", &bump];
        let signer: &[&[&[u8]]] = &[seeds];
        token::mint_to(
            CpiContext::new_with_signer(
                Token::id(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.user_token.to_account_info(),
                    authority: ctx.accounts.faucet.to_account_info(),
                },
                signer,
            ),
            amount,
        )
    }

    /// Creates a circle with its vault + reserve, and makes the creator member #1
    /// (locking one contribution as collateral).
    pub fn create_circle(ctx: Context<CreateCircle>, params: CreateCircleParams) -> Result<()> {
        let n = params.max_members as u64;
        require!(params.contribution > 0, TurnError::InvalidParams);
        require!(
            params.max_members >= 2 && params.max_members as usize <= MAX_MEMBERS,
            TurnError::InvalidParams
        );
        require!(params.round_secs >= MIN_ROUND_SECS, TurnError::InvalidParams);
        require!(params.grace_secs >= 0 && params.grace_secs <= params.round_secs, TurnError::InvalidParams);
        require!(params.local_name.len() <= MAX_LOCAL_NAME, TurnError::InvalidParams);
        require!(params.late_fee_bps as u64 <= 5_000, TurnError::InvalidParams);
        let secured = params.holdback_bps as u64 + params.reserve_bps as u64;
        require!(secured <= BPS, TurnError::InvalidParams);
        // Default protection: the round-1 winner's holdback + reserve cut + collateral must cover
        // everything they still owe, so a walk-away never costs other members anything.
        require!(secured * n >= BPS * n.saturating_sub(2), TurnError::InvalidParams);
        require!(params.payout_mode == PayoutMode::Fixed, TurnError::ModeNotSupported);
        params
            .contribution
            .checked_mul(n)
            .ok_or(TurnError::Overflow)?;

        let now = Clock::get()?.unix_timestamp;
        let creator = ctx.accounts.creator.key();
        let rep = &mut ctx.accounts.creator_rep;
        if rep.wallet == Pubkey::default() {
            rep.wallet = creator;
            rep.bump = ctx.bumps.creator_rep;
        }
        let score = rep.score(params.verified_seeker);

        let c = &mut ctx.accounts.circle;
        c.creator = creator;
        c.circle_id = params.circle_id;
        c.mint = ctx.accounts.mint.key();
        c.contribution = params.contribution;
        c.max_members = params.max_members;
        c.member_count = 1;
        c.round_secs = params.round_secs;
        c.current_round = 0;
        c.round_start = 0;
        c.payout_mode = params.payout_mode;
        c.holdback_bps = params.holdback_bps;
        c.reserve_bps = params.reserve_bps;
        c.late_fee_bps = params.late_fee_bps;
        c.grace_secs = params.grace_secs;
        c.status = CircleStatus::Forming;
        c.local_name = params.local_name;
        c.paid_count = 0;
        c.defaulted_count = 0;
        c.settled_count = 0;
        c.reserve_share = 0;
        c.created_at = now;
        c.bump = ctx.bumps.circle;
        c.vault_bump = ctx.bumps.vault;
        c.reserve_bump = ctx.bumps.reserve;
        c.roster = vec![RosterEntry { wallet: creator, score }];

        let m = &mut ctx.accounts.member;
        m.circle = c.key();
        m.wallet = creator;
        m.position = 0;
        m.collateral = params.contribution;
        m.verified_seeker = params.verified_seeker;
        m.bump = ctx.bumps.member;

        transfer_user(
            ctx.accounts.creator_token.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.creator.to_account_info(),
            params.contribution,
        )
    }

    /// Joins a forming circle, locking one contribution as collateral. When the circle fills up,
    /// payout order is fixed from Reputation (clean history first, no history last) and round 1 starts.
    pub fn join(ctx: Context<Join>, verified_seeker: bool) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let joiner = ctx.accounts.joiner.key();
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Forming, TurnError::NotActive);
        require!(c.member_count < c.max_members, TurnError::CircleFull);

        let rep = &mut ctx.accounts.rep;
        if rep.wallet == Pubkey::default() {
            rep.wallet = joiner;
            rep.bump = ctx.bumps.rep;
        }
        let score = rep.score(verified_seeker);
        c.roster.push(RosterEntry { wallet: joiner, score });
        c.member_count = c.member_count.checked_add(1).ok_or(TurnError::Overflow)?;

        let m = &mut ctx.accounts.member;
        m.circle = c.key();
        m.wallet = joiner;
        m.position = c.member_count - 1;
        m.collateral = c.contribution;
        m.verified_seeker = verified_seeker;
        m.bump = ctx.bumps.member;

        if c.member_count == c.max_members {
            // Stable sort: equal scores keep join order.
            c.roster.sort_by(|a, b| b.score.cmp(&a.score));
            c.status = CircleStatus::Active;
            c.round_start = now;
            if let Some(p) = c.roster.iter().position(|e| e.wallet == joiner) {
                m.position = p as u8;
            }
        }
        let amount = c.contribution;
        transfer_user(
            ctx.accounts.joiner_token.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.joiner.to_account_info(),
            amount,
        )
    }

    /// Pays toward the current round (partial payments accumulate). Outstanding debt is repaid first.
    /// After deadline + grace a late fee is added and goes to the reserve.
    pub fn contribute(ctx: Context<Contribute>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Active, TurnError::NotActive);
        require!(amount > 0, TurnError::InvalidParams);
        let m = &mut ctx.accounts.member;
        let (to_vault, to_reserve) = apply_payment(c, m, amount, now)?;
        transfer_user(
            ctx.accounts.payer_token.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.payer.to_account_info(),
            to_vault,
        )?;
        transfer_user(
            ctx.accounts.payer_token.to_account_info(),
            ctx.accounts.reserve.to_account_info(),
            ctx.accounts.payer.to_account_info(),
            to_reserve,
        )
    }

    /// Auto-pay: permissionless pull of what a member owes this round, using an SPL `approve`
    /// the member gave to the circle PDA. Capped by that allowance; revocable at any time.
    pub fn collect(ctx: Context<Collect>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let circle_key = ctx.accounts.circle.key();
        let src = &ctx.accounts.member_token;
        require!(
            src.delegate.is_some() && src.delegate.unwrap() == circle_key,
            TurnError::NoAllowance
        );
        let allowance = src.delegated_amount.min(src.amount);
        require!(allowance > 0, TurnError::NoAllowance);

        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Active, TurnError::NotActive);
        let m = &mut ctx.accounts.member;
        let (to_vault, to_reserve) = apply_payment(c, m, allowance, now)?;

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        transfer_signed(
            ctx.accounts.member_token.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            c.to_account_info(),
            seeds,
            to_vault,
        )?;
        transfer_signed(
            ctx.accounts.member_token.to_account_info(),
            ctx.accounts.reserve.to_account_info(),
            c.to_account_info(),
            seeds,
            to_reserve,
        )
    }

    /// Permissionless once the round deadline has passed and every member has paid or been covered.
    /// The winner gets pot − reserve cut − holdback (− any debt they owe); the round advances.
    pub fn payout(ctx: Context<Payout>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Active, TurnError::NotActive);
        require!(now >= c.deadline(), TurnError::RoundNotOver);
        require!(c.paid_count == c.member_count, TurnError::RoundUnpaid);

        let r = c.current_round;
        let w = &mut ctx.accounts.winner_member;
        require!(c.roster[r as usize].wallet == w.wallet, TurnError::Unauthorized);
        require!(!w.received, TurnError::AlreadyReceived);

        let pot = c.pot().ok_or(TurnError::Overflow)?;
        let cut = bps(pot, c.reserve_bps)?;
        let mut hold = bps(pot, c.holdback_bps)?;
        let mut avail = sub(sub(pot, cut)?, hold)?;
        let mut to_reserve = cut;

        // Repay reserve-fronted debt (+ late fees) from the payout, then from the holdback.
        let d1 = w.debt.min(avail);
        avail = sub(avail, d1)?;
        let d2 = sub(w.debt, d1)?.min(hold);
        hold = sub(hold, d2)?;
        w.debt = sub(sub(w.debt, d1)?, d2)?;
        to_reserve = add(add(to_reserve, d1)?, d2)?;

        // Restore collateral that was used to cover this member's own missed round.
        let topup = c.contribution.saturating_sub(w.collateral).min(avail);
        avail = sub(avail, topup)?;
        w.collateral = add(w.collateral, topup)?;

        w.held_back = add(w.held_back, hold)?;
        w.received = true;
        w.position = r;

        // Advance the round.
        let next_start = c.round_start.checked_add(c.round_secs).ok_or(TurnError::Overflow)?;
        c.round_start = if next_start.saturating_add(c.round_secs) <= now { now } else { next_start.max(now) };
        c.current_round = r.checked_add(1).ok_or(TurnError::Overflow)?;
        c.paid_count = 0;
        if c.current_round >= c.member_count {
            c.status = CircleStatus::Completed;
        }
        msg!("payout round={} net={} holdback={} reserve={}", r, avail, hold, to_reserve);

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        let auth = c.to_account_info();
        transfer_signed(
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.reserve.to_account_info(),
            auth.clone(),
            seeds,
            to_reserve,
        )?;
        transfer_signed(
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.winner_token.to_account_info(),
            auth,
            seeds,
            avail,
        )
    }

    /// Permissionless after the deadline, for a member who has NOT received yet: the reserve fronts
    /// the missing amount (falling back to the member's own collateral if the reserve is short).
    /// The fronted amount + late fee becomes debt, deducted from their own future payout.
    pub fn cover_shortfall(ctx: Context<CoverShortfall>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Active, TurnError::NotActive);
        require!(now >= c.deadline(), TurnError::RoundNotOver);
        let m = &mut ctx.accounts.member;
        let r = c.current_round;
        require!(!m.has_paid(r), TurnError::AlreadyPaid);
        require!(!m.received, TurnError::AlreadyReceived);

        let missing = c.contribution.saturating_sub(m.partial_for(r));
        let from_reserve = missing.min(ctx.accounts.reserve.amount);
        let from_collateral = sub(missing, from_reserve)?;
        require!(from_collateral <= m.collateral, TurnError::ReserveEmpty);
        m.collateral = sub(m.collateral, from_collateral)?;
        let fee = bps(missing, c.late_fee_bps)?;
        m.debt = add(add(m.debt, from_reserve)?, fee)?;
        mark_round_satisfied(c, m, false)?;

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        transfer_signed(
            ctx.accounts.reserve.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            c.to_account_info(),
            seeds,
            from_reserve,
        )
    }

    /// Permissionless after deadline + grace, for a member who already received the pot and has not
    /// paid: their collateral + holdback are seized into the reserve, the reserve covers the round,
    /// the member is marked defaulted and their on-chain Reputation records the default.
    pub fn slash(ctx: Context<Slash>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Active, TurnError::NotActive);
        let grace_end = c.deadline().checked_add(c.grace_secs).ok_or(TurnError::Overflow)?;
        require!(now > grace_end, TurnError::GraceNotOver);
        let m = &mut ctx.accounts.member;
        let r = c.current_round;
        require!(!m.has_paid(r), TurnError::AlreadyPaid);
        require!(m.received, TurnError::NotDefaulted);

        let missing = c.contribution.saturating_sub(m.partial_for(r));
        let seized = add(m.collateral, m.held_back)?;
        let reserve_after = add(ctx.accounts.reserve.amount, seized)?;
        require!(reserve_after >= missing, TurnError::ReserveEmpty);
        m.collateral = 0;
        m.held_back = 0;
        if !m.defaulted {
            m.defaulted = true;
            c.defaulted_count = c.defaulted_count.checked_add(1).ok_or(TurnError::Overflow)?;
            let rep = &mut ctx.accounts.rep;
            rep.defaults = rep.defaults.saturating_add(1);
        }
        mark_round_satisfied(c, m, false)?;
        msg!("slash seized={} covered={}", seized, missing);

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        let auth = c.to_account_info();
        if seized >= missing {
            transfer_signed(
                ctx.accounts.vault.to_account_info(),
                ctx.accounts.reserve.to_account_info(),
                auth,
                seeds,
                seized - missing,
            )
        } else {
            transfer_signed(
                ctx.accounts.reserve.to_account_info(),
                ctx.accounts.vault.to_account_info(),
                auth,
                seeds,
                missing - seized,
            )
        }
    }

    /// A member claims their holdback once every round is paid and they owe nothing.
    pub fn release_holdback(ctx: Context<ReleaseHoldback>) -> Result<()> {
        let c = &ctx.accounts.circle;
        let m = &mut ctx.accounts.member;
        require!(!m.defaulted && m.debt == 0, TurnError::HoldbackLocked);
        require!(m.paid_all(c.member_count), TurnError::HoldbackLocked);
        let amount = m.held_back;
        require!(amount > 0, TurnError::NothingOwed);
        m.held_back = 0;

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        transfer_signed(
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.wallet_token.to_account_info(),
            c.to_account_info(),
            seeds,
            amount,
        )
    }

    /// Permissionless after the final payout: fixes each non-defaulted member's equal share of the
    /// unused reserve. Members are then paid out one by one with `settle_member`.
    pub fn close_circle(ctx: Context<CloseCircle>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Completed, TurnError::NotCompleted);
        let good = c.member_count.saturating_sub(c.defaulted_count) as u64;
        c.reserve_share = if good > 0 { ctx.accounts.reserve.amount / good } else { 0 };
        c.status = CircleStatus::Closed;
        Ok(())
    }

    /// Permissionless: refunds a member's collateral + remaining holdback + reserve share (if in good
    /// standing) to their own token account, and writes the circle to their Reputation.
    pub fn settle_member(ctx: Context<SettleMember>) -> Result<()> {
        let c = &mut ctx.accounts.circle;
        require!(c.status == CircleStatus::Closed, TurnError::NotCompleted);
        let m = &mut ctx.accounts.member;
        require!(!m.settled, TurnError::AlreadySettled);
        m.settled = true;
        c.settled_count = c.settled_count.checked_add(1).ok_or(TurnError::Overflow)?;

        let rep = &mut ctx.accounts.rep;
        rep.on_time = rep.on_time.saturating_add(m.on_time_count);
        rep.late = rep.late.saturating_add(m.late_count);

        let (from_vault, debt_pay, share) = if m.defaulted {
            (0, 0, 0)
        } else {
            rep.circles_completed = rep.circles_completed.saturating_add(1);
            let held = add(m.collateral, m.held_back)?;
            let debt_pay = m.debt.min(held);
            (sub(held, debt_pay)?, debt_pay, c.reserve_share)
        };
        m.collateral = 0;
        m.held_back = 0;
        m.debt = sub(m.debt, debt_pay)?;

        circle_seeds!(c, id, bump);
        let creator = c.creator;
        let seeds: &[&[u8]] = &[b"circle", creator.as_ref(), &id, &bump];
        let auth = c.to_account_info();
        transfer_signed(
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.member_token.to_account_info(),
            auth.clone(),
            seeds,
            from_vault,
        )?;
        transfer_signed(
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.reserve.to_account_info(),
            auth.clone(),
            seeds,
            debt_pay,
        )?;
        transfer_signed(
            ctx.accounts.reserve.to_account_info(),
            ctx.accounts.member_token.to_account_info(),
            auth,
            seeds,
            share,
        )
    }
}

// ───────────────────────────── accounts ─────────────────────────────

#[derive(Accounts)]
pub struct InitFaucet<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + FaucetState::INIT_SPACE, seeds = [b"faucet"], bump)]
    pub faucet: Box<Account<'info, FaucetState>>,
    #[account(
        init,
        payer = admin,
        seeds = [b"usdc"],
        bump,
        mint::decimals = 6,
        mint::authority = faucet,
    )]
    pub mint: Box<Account<'info, Mint>>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(day: u64)]
pub struct FaucetMint<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [b"faucet"], bump = faucet.bump, has_one = mint)]
    pub faucet: Box<Account<'info, FaucetState>>,
    #[account(mut)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = mint,
        associated_token::authority = user,
    )]
    pub user_token: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + FaucetClaim::INIT_SPACE,
        seeds = [b"claim", user.key().as_ref(), &day.to_le_bytes()],
        bump,
    )]
    pub claim: Box<Account<'info, FaucetClaim>>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

#[derive(Accounts)]
#[instruction(params: CreateCircleParams)]
pub struct CreateCircle<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Circle::INIT_SPACE,
        seeds = [b"circle", creator.key().as_ref(), &params.circle_id.to_le_bytes()],
        bump,
    )]
    pub circle: Box<Account<'info, Circle>>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = creator,
        seeds = [b"vault", circle.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = circle,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = creator,
        seeds = [b"reserve", circle.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = circle,
    )]
    pub reserve: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = creator,
        space = 8 + Member::INIT_SPACE,
        seeds = [b"member", circle.key().as_ref(), creator.key().as_ref()],
        bump,
    )]
    pub member: Box<Account<'info, Member>>,
    #[account(
        init_if_needed,
        payer = creator,
        space = 8 + Reputation::INIT_SPACE,
        seeds = [b"rep", creator.key().as_ref()],
        bump,
    )]
    pub creator_rep: Box<Account<'info, Reputation>>,
    #[account(mut, token::mint = mint, token::authority = creator)]
    pub creator_token: Box<Account<'info, TokenAccount>>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Join<'info> {
    #[account(mut)]
    pub joiner: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        init,
        payer = joiner,
        space = 8 + Member::INIT_SPACE,
        seeds = [b"member", circle.key().as_ref(), joiner.key().as_ref()],
        bump,
    )]
    pub member: Box<Account<'info, Member>>,
    #[account(
        init_if_needed,
        payer = joiner,
        space = 8 + Reputation::INIT_SPACE,
        seeds = [b"rep", joiner.key().as_ref()],
        bump,
    )]
    pub rep: Box<Account<'info, Reputation>>,
    #[account(mut, token::mint = circle.mint, token::authority = joiner)]
    pub joiner_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    pub payer: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        mut,
        seeds = [b"member", circle.key().as_ref(), payer.key().as_ref()],
        bump = member.bump,
        has_one = circle,
    )]
    pub member: Box<Account<'info, Member>>,
    #[account(mut, token::mint = circle.mint, token::authority = payer)]
    pub payer_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Collect<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub member: Box<Account<'info, Member>>,
    #[account(
        mut,
        token::mint = circle.mint,
        constraint = member_token.owner == member.wallet @ TurnError::Unauthorized,
    )]
    pub member_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Payout<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub winner_member: Box<Account<'info, Member>>,
    #[account(
        mut,
        token::mint = circle.mint,
        constraint = winner_token.owner == winner_member.wallet @ TurnError::Unauthorized,
    )]
    pub winner_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CoverShortfall<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub member: Box<Account<'info, Member>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Slash<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub member: Box<Account<'info, Member>>,
    #[account(mut, seeds = [b"rep", member.wallet.as_ref()], bump = rep.bump)]
    pub rep: Box<Account<'info, Reputation>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ReleaseHoldback<'info> {
    pub wallet: Signer<'info>,
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        mut,
        seeds = [b"member", circle.key().as_ref(), wallet.key().as_ref()],
        bump = member.bump,
        has_one = circle,
    )]
    pub member: Box<Account<'info, Member>>,
    #[account(mut, token::mint = circle.mint, token::authority = wallet)]
    pub wallet_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CloseCircle<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct SettleMember<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(mut, has_one = circle)]
    pub member: Box<Account<'info, Member>>,
    #[account(mut, seeds = [b"rep", member.wallet.as_ref()], bump = rep.bump)]
    pub rep: Box<Account<'info, Reputation>>,
    #[account(
        mut,
        token::mint = circle.mint,
        constraint = member_token.owner == member.wallet @ TurnError::Unauthorized,
    )]
    pub member_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"vault", circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"reserve", circle.key().as_ref()], bump = circle.reserve_bump)]
    pub reserve: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}
