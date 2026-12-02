-- PlayBoard: Google Auth Profiles, Chapter 1-5 Cloud Sync, & Unified VietQR Pro Payment Schema
-- Run this migration once in Supabase SQL Editor (idempotent).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  email text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Full Campaign & Chapter 1-5 Progress Sync
create table if not exists public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version integer not null default 1,
  master_snapshot jsonb not null,
  chapter1_save text,
  highest_chapter integer not null default 1,
  wallet_cash bigint not null default 50000000,
  updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

drop policy if exists "Users can read own progress" on public.user_progress;
create policy "Users can read own progress"
  on public.user_progress for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own progress" on public.user_progress;
create policy "Users can insert own progress"
  on public.user_progress for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own progress" on public.user_progress;
create policy "Users can update own progress"
  on public.user_progress for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- VietQR Pro Orders (Service Role API only)
create table if not exists public.pro_orders (
  order_code text primary key,
  user_id uuid references auth.users(id) on delete set null,
  plan_id text not null default 'playboard-pro',
  amount_vnd integer not null,
  paid_amount_vnd integer,
  status text not null check (status in ('pending', 'paid', 'expired', 'underpaid')),
  created_at bigint not null,
  expires_at bigint not null,
  paid_at bigint,
  license_token text,
  license_expires_at bigint,
  transaction_id text,
  provider text
);

create index if not exists idx_pro_orders_user_id on public.pro_orders(user_id);

alter table public.pro_orders enable row level security;

-- Processed Bank Webhook Transactions (Idempotency, Service Role API only)
create table if not exists public.pro_processed_txs (
  tx_key text primary key,
  order_code text not null,
  created_at bigint not null
);

alter table public.pro_processed_txs enable row level security;

-- Verified Pro User Entitlements (Client can SELECT own row; only Service Role writes)
create table if not exists public.pro_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  order_code text not null,
  license_token text not null,
  expires_at bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.pro_entitlements enable row level security;

drop policy if exists "Users can read own pro entitlement" on public.pro_entitlements;
create policy "Users can read own pro entitlement"
  on public.pro_entitlements for select
  using (auth.uid() = user_id);
