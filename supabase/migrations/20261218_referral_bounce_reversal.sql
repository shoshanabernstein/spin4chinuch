-- Referral change (2026-12-18): when an invite email bounces (the address doesn't exist),
-- the inviter's $2 is taken back. Resend reports the bounce to /api/inbound-email, which
-- calls reverse_bounced_referral with the email's id.

alter table public.referrals add column if not exists bounced_at timestamptz;

-- Takes back the $2 for one bounced invite, once. Skipped if the friend signed up anyway.
-- If part of the $2 was already spent, only what is left is taken (the balance never goes below $0).
-- Returns false when no sent invite has that email id (yet).
create or replace function public.reverse_bounced_referral(p_email_id text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.referrals%rowtype;
begin
  select * into r from public.referrals where email_id = p_email_id for update;
  if not found then return false; end if;
  if r.bounced_at is not null or r.claimed_by is not null then return true; end if;
  update public.referrals set bounced_at = now() where id = r.id;
  update public.profiles
    set discount_balance_cents = greatest(discount_balance_cents - 200, 0), updated_at = now()
    where id = r.referrer_id;
  return true;
end $function$;
revoke all on function public.reverse_bounced_referral(text) from public, anon, authenticated;
grant execute on function public.reverse_bounced_referral(text) to service_role;

-- The invite that already bounced today (ygreun123@gmail.com, sent 2026-12-18).
select public.reverse_bounced_referral('01a28a0b-f144-7ca5-aae1-c48cc73556b7');
