-- Referral program: a signed-in user invites someone who has no account yet.
-- When the invited person signs up with that email, they get a $10 discount and
-- the referrer gets $2, both added to profiles.discount_balance_cents (the same
-- balance checkout already applies). Server-only: RLS on, no policies.

-- Treats address variations as the same person (case, Gmail dots, "+tags"),
-- so nobody can invite themselves under a slightly different address.
create or replace function public.normalize_email(p_email text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when split_part(lower(trim(p_email)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(trim(p_email)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(trim(p_email)), '@', 1), '+', 1) || '@' || split_part(lower(trim(p_email)), '@', 2)
  end;
$function$;

create index if not exists profiles_normalized_email_idx on public.profiles (public.normalize_email(email));

create table if not exists public.referrals (
  id bigint generated always as identity primary key,
  email text not null,
  email_key text not null unique,
  referrer_id uuid not null references auth.users (id) on delete cascade,
  referrer_name text not null,
  created_at timestamptz not null default now(),
  email_id text,
  claimed_by uuid references auth.users (id) on delete set null,
  claimed_at timestamptz
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id, created_at desc);
alter table public.referrals enable row level security;

-- Records an invitation, or explains why it can't be sent.
create or replace function public.create_referral(p_referrer uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  referrer public.profiles%rowtype;
  invite_key text := public.normalize_email(p_email);
  ref_name text;
  created public.referrals%rowtype;
begin
  if p_email is null or p_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    raise exception 'Enter a valid email address';
  end if;
  select * into referrer from public.profiles where id = p_referrer;
  if not found then raise exception 'Please sign in again'; end if;
  if invite_key = public.normalize_email(referrer.email) then
    raise exception 'You can''t refer yourself';
  end if;
  if exists (select 1 from public.profiles where public.normalize_email(email) = invite_key) then
    raise exception 'This person already has an account, so they can''t be referred';
  end if;
  ref_name := nullif(trim(concat_ws(' ', referrer.first_name, referrer.last_name)), '');
  insert into public.referrals (email, email_key, referrer_id, referrer_name)
  values (lower(trim(p_email)), invite_key, p_referrer, coalesce(ref_name, 'A friend'))
  on conflict (email_key) do nothing
  returning * into created;
  if not found then raise exception 'Someone has already invited this person'; end if;
  return to_jsonb(created);
end $function$;
revoke all on function public.create_referral(uuid, text) from public, anon, authenticated;
grant execute on function public.create_referral(uuid, text) to service_role;

-- On sign-up, credit both sides once. Never blocks account creation.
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
      update public.profiles set discount_balance_cents = discount_balance_cents + 200 where id = r.referrer_id;
    end if;
  exception when others then
    raise warning 'Referral credit failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;
revoke all on function public.referrals_claim_on_signup() from public, anon, authenticated;

drop trigger if exists profiles_referral_claim on public.profiles;
create trigger profiles_referral_claim
  after insert on public.profiles
  for each row execute function public.referrals_claim_on_signup();
