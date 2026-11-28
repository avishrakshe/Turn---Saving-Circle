-- Turn backend schema. Supabase never holds funds or private keys.
-- Writes go through Edge Functions (service role) after Sign In With Solana verification,
-- so a wallet can only read/write its own profile. Anonymous clients get read access to
-- public data only (fx rates, circle metadata, the "Verified Seeker" badge).

create table if not exists public.profiles (
  wallet text primary key,
  display_name text,
  language text not null default 'en',
  currency text not null default 'USD',
  timezone text not null default 'UTC',
  verified_seeker boolean not null default false,
  seeker_mints text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.circles_meta (
  circle_pda text primary key,
  local_name text,
  invite_url text,
  scam_check jsonb,
  created_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id bigserial primary key,
  wallet text not null references public.profiles(wallet) on delete cascade,
  circle_pda text not null,
  due_at timestamptz not null,
  audio_url text,
  sent boolean not null default false
);

create table if not exists public.fx_rates (
  currency text primary key,
  usd_rate numeric not null,
  source_url text,
  fetched_at timestamptz not null default now()
);

create table if not exists public.agent_log (
  id bigserial primary key,
  wallet text not null,
  kind text not null,
  payload jsonb not null,
  hash text not null,
  tx_sig text not null unique,
  created_at timestamptz not null default now()
);

-- Single-use SIWS payloads issued by verify-seeker (service role only).
create table if not exists public.siws_nonces (
  nonce text primary key,
  payload jsonb not null,
  expires_at timestamptz not null
);

-- Device-level anti-Sybil: one Seeker Genesis Token mint per badge.
create table if not exists public.seeker_claims (
  mint_address text primary key,
  wallet text not null,
  claimed_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.circles_meta enable row level security;
alter table public.reminders enable row level security;
alter table public.fx_rates enable row level security;
alter table public.agent_log enable row level security;
alter table public.siws_nonces enable row level security;
alter table public.seeker_claims enable row level security;

-- Public reads (no personal data).
create policy "fx rates are public" on public.fx_rates for select using (true);
create policy "circle metadata is public" on public.circles_meta for select using (true);

-- A badge view exposes only wallet + verified flag, never language/timezone.
create or replace view public.public_badges with (security_invoker = false) as
  select wallet, verified_seeker from public.profiles where verified_seeker;
grant select on public.public_badges to anon, authenticated;

-- profiles / reminders / agent_log / siws_nonces / seeker_claims: no anon policies at all.
-- Every read/write of a wallet's own data goes through an Edge Function that first verifies a
-- Sign In With Solana signature for that wallet and then uses the service role.
