use anchor_lang::prelude::*;

#[error_code]
pub enum TurnError {
    #[msg("Circle is full")]
    CircleFull,
    #[msg("Circle is not active")]
    NotActive,
    #[msg("Round deadline has not passed yet")]
    RoundNotOver,
    #[msg("This round is already paid")]
    AlreadyPaid,
    #[msg("Nothing is owed")]
    NothingOwed,
    #[msg("Member has not received the pot; use cover_shortfall")]
    NotDefaulted,
    #[msg("Grace period is not over")]
    GraceNotOver,
    #[msg("Member already received the pot; use slash")]
    AlreadyReceived,
    #[msg("Holdback is locked until every round is paid")]
    HoldbackLocked,
    #[msg("Daily faucet cap reached")]
    FaucetCapReached,
    #[msg("Invalid parameters")]
    InvalidParams,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Not every member has paid or been covered this round")]
    RoundUnpaid,
    #[msg("Reserve and collateral cannot cover this shortfall")]
    ReserveEmpty,
    #[msg("Circle has not completed")]
    NotCompleted,
    #[msg("Member already settled")]
    AlreadySettled,
    #[msg("No delegated allowance for the circle")]
    NoAllowance,
    #[msg("Payout mode not supported yet")]
    ModeNotSupported,
}
