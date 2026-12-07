-- Referral change (2026-12-07): the person who invites gets their $2 as soon as the
-- invite email is sent, instead of when the friend signs up. No limit per person
-- (the campaign's choice). The friend still gets $10 at sign-up, and the inviter
-- still gets a free spin on the friend's first paid purchase.

-- Records the sent email and credits the inviter $2, once per invite.
create or replace function public.confirm_referral_sent(p_id bigint, p_email_id text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  inviter uuid;
begin
  update public.referrals set email_id = p_email_id
    where id = p_id and email_id is null
    returning referrer_id into inviter;
  if not found then return false; end if;
  update public.profiles
    set discount_balance_cents = discount_balance_cents + 200, updated_at = now()
    where id = inviter;
  return true;
end $function$;
revoke all on function public.confirm_referral_sent(bigint, text) from public, anon, authenticated;
grant execute on function public.confirm_referral_sent(bigint, text) to service_role;

-- On sign-up only the friend is credited now (the inviter was already paid at invite time).
create or replace function public.referrals_claim_on_signup()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.referrals%rowtype;
begin
  begin
    select * into r from public.referrals
      where email_key = public.normalize_email(new.email) and claimed_by is null
      for update;
    if found and r.referrer_id <> new.id then
      update public.referrals set claimed_by = new.id, claimed_at = now() where id = r.id;
      update public.profiles set discount_balance_cents = discount_balance_cents + 1000 where id = new.id;
    end if;
  exception when others then
    raise warning 'Referral credit failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;
revoke all on function public.referrals_claim_on_signup() from public, anon, authenticated;
