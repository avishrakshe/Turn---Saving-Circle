use anchor_lang::prelude::*;

pub const MAX_MEMBERS: usize = 20;
pub const MAX_LOCAL_NAME: usize = 24;
pub const BPS: u64 = 10_000;
/// Shortest allowed round. 120 s lets judges watch a payout within minutes on devnet.
pub const MIN_ROUND_SECS: i64 = 120;
pub const SECONDS_PER_DAY: i64 = 86_400;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum PayoutMode {
    Fixed,
    Random,
    Auction,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum CircleStatus {
    Forming,
    Active,
    Completed,
    Closed,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub struct RosterEntry {
    pub wallet: Pubkey,
    /// Reputation score snapshot taken at join time (higher = earlier turn).
    pub score: i32,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateCircleParams {
    pub circle_id: u64,
    pub contribution: u64,
    pub max_members: u8,
    pub round_secs: i64,
    pub payout_mode: PayoutMode,
    pub holdback_bps: u16,
    pub reserve_bps: u16,
    pub late_fee_bps: u16,
    pub grace_secs: i64,
    pub local_name: String,
    pub verified_seeker: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Circle {
    pub creator: Pubkey,
    pub circle_id: u64,
    pub mint: Pubkey,
    pub contribution: u64,
    pub max_members: u8,
    pub member_count: u8,
    pub round_secs: i64,
    pub current_round: u8,
    pub round_start: i64,
    pub payout_mode: PayoutMode,
    pub holdback_bps: u16,
    pub reserve_bps: u16,
    pub late_fee_bps: u16,
    pub grace_secs: i64,
    pub status: CircleStatus,
    #[max_len(24)]
    pub local_name: String,
    /// Members whose obligation for `current_round` is satisfied (paid or covered).
    pub paid_count: u8,
    pub defaulted_count: u8,
    pub settled_count: u8,
    /// Equal share of the unused reserve per non-defaulted member, fixed by `close_circle`.
    pub reserve_share: u64,
    pub created_at: i64,
    pub bump: u8,
    pub vault_bump: u8,
    pub reserve_bump: u8,
    /// Join order while forming; payout order (index = position) once active.
    #[max_len(20)]
    pub roster: Vec<RosterEntry>,
}

impl Circle {
    pub fn deadline(&self) -> i64 {
        self.round_start.saturating_add(self.round_secs)
    }
    pub fn pot(&self) -> Option<u64> {
        self.contribution.checked_mul(self.member_count as u64)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Member {
    pub circle: Pubkey,
    pub wallet: Pubkey,
    /// Payout position (0-based). Provisional until the circle is full; the roster order is canonical.
    pub position: u8,
    pub collateral: u64,
    /// Bit r set = obligation for round r satisfied (paid by the member or covered).
    pub paid_rounds: u64,
    pub partial_paid: u64,
    /// Round that `partial_paid` refers to.
    pub partial_round: u8,
    /// Owed to the reserve (fronted shortfall + late fee).
    pub debt: u64,
    pub received: bool,
    pub held_back: u64,
    pub verified_seeker: bool,
    pub defaulted: bool,
    pub settled: bool,
    pub on_time_count: u32,
    pub late_count: u32,
    pub bump: u8,
}

impl Member {
    pub fn has_paid(&self, round: u8) -> bool {
        self.paid_rounds & (1u64 << round) != 0
    }
    pub fn mark_paid(&mut self, round: u8) {
        self.paid_rounds |= 1u64 << round;
    }
    pub fn partial_for(&self, round: u8) -> u64 {
        if self.partial_round == round {
            self.partial_paid
        } else {
            0
        }
    }
    pub fn paid_all(&self, rounds: u8) -> bool {
        let mask = if rounds >= 64 { u64::MAX } else { (1u64 << rounds) - 1 };
        self.paid_rounds & mask == mask
    }
}

/// Non-transferable on-chain credit history. There is no instruction that moves it.
#[account]
#[derive(InitSpace)]
pub struct Reputation {
    pub wallet: Pubkey,
    pub circles_completed: u32,
    pub defaults: u32,
    pub on_time: u32,
    pub late: u32,
    pub bump: u8,
}

impl Reputation {
    /// Payout-order score. A default always outweighs any amount of clean history or the Seeker hint.
    pub fn score(&self, verified_seeker: bool) -> i32 {
        let clean = (self.circles_completed as i64) * 10 + (self.on_time as i64) * 2
            - (self.late as i64) * 3;
        let clean = clean.clamp(0, 5_000);
        let mut s = clean - (self.defaults as i64) * 10_000;
        if verified_seeker && self.defaults == 0 {
            s += 1;
        }
        s.clamp(i32::MIN as i64, i32::MAX as i64) as i32
    }
}

#[account]
#[derive(InitSpace)]
pub struct FaucetState {
    pub admin: Pubkey,
    pub mint: Pubkey,
    pub daily_cap: u64,
    pub bump: u8,
    pub mint_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct FaucetClaim {
    pub wallet: Pubkey,
    pub day: u64,
    pub claimed: u64,
    pub bump: u8,
}
