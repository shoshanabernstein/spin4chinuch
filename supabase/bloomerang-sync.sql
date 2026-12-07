-- Run in Supabase SQL Editor before enabling BLOOMERANG_ENABLED.
-- Durable write receipts are intentionally independent of campaign resets.
begin;
create table if not exists public.bloomerang_sync_receipts (
  key text primary key,
  remote_id bigint check (remote_id > 0),
  write_started_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.bloomerang_sync_receipts enable row level security;
revoke all on public.bloomerang_sync_receipts from public, anon, authenticated;
grant select, insert, update on public.bloomerang_sync_receipts to service_role;
commit;
