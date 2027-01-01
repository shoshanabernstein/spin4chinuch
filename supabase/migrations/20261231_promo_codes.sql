-- Promo codes (2026-12-31): each person gets their own one-time code (like SPIN-X2PH8)
-- for a percent off their spins. A code only works for the account with the email it was
-- made for, once, until its end date. Entered on the Buy Spins page; the percent comes off
-- first, then any discount balance they already have. Codes are created and emailed from
-- the admin Promo Codes page (server only; RLS on, no policies).

begin;

create table public.promo_codes (
  id bigint generated always as identity primary key,
  code text not null unique check (code ~ '^SPIN-[A-Z0-9]{5}$'),
  email text not null,
  email_key text not null,
  percent integer not null check (percent between 1 and 100),
  expires_at timestamptz not null,
  batch_name text,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  emailed_at timestamptz,
  email_id text,
  used_at timestamptz,
  used_by uuid references public.profiles(id),
  used_quote_id uuid,
  saved_cents integer
);
create index promo_codes_email_key on public.promo_codes (email_key);
alter table public.promo_codes enable row level security;
revoke all on public.promo_codes from public, anon, authenticated;
grant all on public.promo_codes to service_role;

-- A checkout quote remembers which promo code it used and how much it took off.
-- "discount" stays the total taken off (promo + discount balance), so amount = subtotal - discount still holds.
alter table campaign_discounts.quotes
  add column promo_code_id bigint references public.promo_codes(id),
  add column promo_cents integer not null default 0;
alter table campaign_discounts.quotes
  add constraint quotes_promo_check check (promo_cents >= 0 and promo_cents <= discount);

-- Finds a usable code for this person, or stops with a message that can be shown to them.
create function public.find_promo_code(p_code text, p_user_id uuid)
returns public.promo_codes
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  pc public.promo_codes%rowtype;
  person_email text;
begin
  select email into person_email from public.profiles where id = p_user_id;
  select * into pc from public.promo_codes where code = upper(trim(p_code));
  if not found then raise exception 'Promo: That promo code was not found. Check the spelling and try again.'; end if;
  if not pc.active then raise exception 'Promo: That promo code is no longer active.'; end if;
  if pc.used_at is not null then raise exception 'Promo: That promo code has already been used.'; end if;
  if pc.expires_at < now() then raise exception 'Promo: That promo code has expired.'; end if;
  if person_email is null or pc.email_key <> public.normalize_email(person_email) then
    raise exception 'Promo: That promo code was sent to a different email address. Sign in with the email it was sent to.';
  end if;
  return pc;
end $function$;
revoke all on function public.find_promo_code(text, uuid) from public, anon, authenticated;
grant execute on function public.find_promo_code(text, uuid) to service_role;

-- For the "Apply" button on Buy Spins.
create function public.check_promo_code(p_code text, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  pc public.promo_codes%rowtype;
begin
  pc := public.find_promo_code(p_code, p_user_id);
  return jsonb_build_object('code', pc.code, 'percent', pc.percent, 'expiresAt', pc.expires_at);
end $function$;
revoke all on function public.check_promo_code(text, uuid) from public, anon, authenticated;
grant execute on function public.check_promo_code(text, uuid) to service_role;

-- Checkout quote, now with an optional promo code (percent off first, then the discount balance).
drop function public.create_discount_quote(uuid, uuid, integer, text);
create function public.create_discount_quote(p_id uuid, p_user_id uuid, p_spins integer, p_package_id text, p_promo_code text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  q campaign_discounts.quotes%rowtype;
  balance integer;
  gross integer;
  pc public.promo_codes%rowtype;
  promo integer := 0;
  from_balance integer;
begin
  select discount_balance_cents into balance from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  select * into q from campaign_discounts.quotes where id=p_id;
  if found then
    if q.user_id <> p_user_id or q.spins <> p_spins or q.package_id <> p_package_id then
      raise exception 'Checkout request does not match';
    end if;
    return to_jsonb(q);
  end if;
  if p_spins is null or p_spins not between 1 and 100 then raise exception 'Invalid spin quantity'; end if;
  gross := case when p_package_id='individual' then p_spins*1800
    when p_package_id='three-spins' and p_spins=3 then 4500
    when p_package_id='six-spins' and p_spins=6 then 8000 else null end;
  if gross is null or p_id is null then raise exception 'Invalid package'; end if;
  if nullif(trim(coalesce(p_promo_code, '')), '') is not null then
    pc := public.find_promo_code(p_promo_code, p_user_id);
    promo := (gross * pc.percent) / 100;
  end if;
  from_balance := least(balance, gross - promo);
  insert into campaign_discounts.quotes(id,user_id,spins,package_id,subtotal,discount,amount,promo_code_id,promo_cents)
  values(p_id,p_user_id,p_spins,p_package_id,gross,promo+from_balance,gross-promo-from_balance,pc.id,promo)
  returning * into q;
  return to_jsonb(q);
end $function$;
revoke all on function public.create_discount_quote(uuid, uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.create_discount_quote(uuid, uuid, integer, text, text) to service_role;

-- Completing checkout takes only the balance part from the discount balance, and marks the promo code used.
create or replace function public.complete_discount_checkout(p_id uuid, p_user_id uuid, p_payment_id text, p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare q campaign_discounts.quotes%rowtype; balance integer; sold bigint; spin_cap integer;
begin
  select discount_balance_cents into balance from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  select * into q from campaign_discounts.quotes where id=p_id and user_id=p_user_id for update;
  if not found or p_amount is distinct from q.amount then raise exception 'Invalid checkout quote'; end if;
  if p_payment_id is null or (q.amount=0 and p_payment_id <> 'free_'||q.id::text)
     or (q.amount>0 and p_payment_id not like 'pi\_%' escape '\') then raise exception 'Invalid payment ID'; end if;
  if q.completed then
    if q.payment_id is distinct from p_payment_id then raise exception 'Payment does not match completed checkout'; end if;
    return to_jsonb(q);
  end if;
  if balance < q.discount - q.promo_cents then raise exception 'Discount balance changed'; end if;
  -- A free order (nothing paid yet) can still be stopped if its code was used on another order.
  if q.amount = 0 and q.promo_code_id is not null and exists (
    select 1 from public.promo_codes where id = q.promo_code_id and used_at is not null and used_quote_id is distinct from q.id
  ) then raise exception 'Promo: That promo code has already been used.'; end if;
  lock table public.payment_logs in exclusive mode;
  select coalesce(sum(spins),0) into sold from public.payment_logs;
  spin_cap := campaign_pool.spin_limit();
  if sold + q.spins > spin_cap then raise exception 'The % spin limit has been reached', spin_cap; end if;
  insert into public.payment_logs(payment_intent_id,user_id,spins,amount)
  values(p_payment_id,p_user_id,q.spins,q.amount);
  update public.profiles set discount_balance_cents=discount_balance_cents-(q.discount-q.promo_cents),
    remaining_spins=remaining_spins+q.spins,total_spins=total_spins+q.spins,updated_at=now() where id=p_user_id;
  if q.promo_code_id is not null then
    -- Never fail here: the person has already paid. A code used twice at once by the same person just stays used.
    update public.promo_codes set used_at=now(), used_by=p_user_id, used_quote_id=q.id, saved_cents=q.promo_cents
      where id=q.promo_code_id and used_at is null;
  end if;
  update campaign_discounts.quotes set completed=true,payment_id=p_payment_id where id=q.id returning * into q;
  return to_jsonb(q);
end $function$;

commit;

select 'promo codes ready' as status,
  (select count(*) from information_schema.columns where table_schema='campaign_discounts' and table_name='quotes' and column_name in ('promo_code_id','promo_cents')) as quote_columns_added;
