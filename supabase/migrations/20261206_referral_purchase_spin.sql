-- Referral bonus: when a referred friend makes their first paid purchase, the
-- person who invited them gets one free spin (once per friend).
--
-- The free spin is recorded in payment_logs as a $0 row ("referral_<id>") so it
-- counts toward the fixed spin pool like any sold spin. If the pool has no room
-- left, no free spin is given. Tax receipts already ignore $0 rows.

alter table public.referrals add column if not exists purchase_rewarded_at timestamptz;

create or replace function public.referrals_reward_on_purchase()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.referrals%rowtype;
  sold bigint;
begin
  begin
    select * into r from public.referrals
      where claimed_by = new.user_id and purchase_rewarded_at is null
      for update;
    if not found or r.referrer_id = new.user_id then return new; end if;

    -- Purchases lock payment_logs before inserting, so this total is stable.
    -- It already includes the purchase that fired this trigger.
    select coalesce(sum(spins), 0) into sold from public.payment_logs;
    if sold + 1 > campaign_pool.spin_limit() then return new; end if;

    insert into public.payment_logs (payment_intent_id, user_id, spins, amount)
    values ('referral_' || r.id, r.referrer_id, 1, 0)
    on conflict (payment_intent_id) do nothing;
    if not found then return new; end if;

    update public.profiles
      set remaining_spins = remaining_spins + 1, total_spins = total_spins + 1, updated_at = now()
      where id = r.referrer_id;
    update public.referrals set purchase_rewarded_at = now() where id = r.id;
  exception when others then
    -- A bonus problem must never block the friend's purchase.
    raise warning 'Referral purchase bonus failed for %: %', new.user_id, sqlerrm;
  end;
  return new;
end $function$;
revoke all on function public.referrals_reward_on_purchase() from public, anon, authenticated;

drop trigger if exists payment_logs_referral_reward on public.payment_logs;
create trigger payment_logs_referral_reward
  after insert on public.payment_logs
  for each row
  when (new.amount > 0)
  execute function public.referrals_reward_on_purchase();
