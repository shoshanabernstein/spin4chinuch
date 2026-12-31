-- Discount slices (2026-12-31): the single "?" mystery-discount slice becomes four
-- slices, "$2 off", "$3 off", "$4 off" and "$5 off".
-- How often they come up stays the same: 3 of every 4 non-prize spins land on a
-- discount slice. Among those, $2 comes up 40% of the time, $3 30%, $4 20%, $5 10%
-- (it was $1/$2/$3/$4 with the same split). The amount goes onto the person's
-- discount balance, which comes off their next purchase.
-- The new slices are spread around the wheel by their created_at (the wheel's order).

begin;

-- The fixed-pool guard blocks adding or switching slices on/off; lift it just for this change
-- (the same way the "?" slice was added), then put it back below.
drop trigger fixed_pool_outcome_guard on public.wheel_outcomes;

insert into public.wheel_outcomes (type, prize_id, label, probability, active, created_at) values
  ('loss', null, '$5 off', 1, true, '2026-07-01'),
  ('loss', null, '$2 off', 1, true, '2026-08-10'),
  ('loss', null, '$3 off', 1, true, '2026-08-27'),
  ('loss', null, '$4 off', 1, true, '2026-10-10');

-- Like "?", they have no results of their own in the fixed pool (they borrow Try Again draws).
insert into campaign_pool.entries (outcome_id, prize_id, initial_count, remaining)
select id, null, 0, 0 from public.wheel_outcomes
where type = 'loss' and prize_id is null and label in ('$2 off', '$3 off', '$4 off', '$5 off');

update public.wheel_outcomes set active = false
where type = 'loss' and prize_id is null and label = '?';

create trigger fixed_pool_outcome_guard before insert or update or delete on public.wheel_outcomes
for each row execute function campaign_pool.guard_outcome();

-- Discount awards were limited to $1-$4; allow $5 too (keep $1 for past awards).
alter table campaign_discounts.awards drop constraint awards_amount_check;
alter table campaign_discounts.awards add constraint awards_amount_check check (amount in (100, 200, 300, 400, 500));

create or replace function public.perform_spin(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  person public.profiles%rowtype;
  outcome public.wheel_outcomes%rowtype;
  prize public.prizes%rowtype;
  slots integer;
  ticket integer;
  chosen bigint;
  item record;
  won_id bigint;
  discount_award integer := 0;
  roll integer;
begin
  select * into person from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if person.remaining_spins <= 0 then raise exception 'No spins remaining'; end if;
  -- Serialize draws across users; do not skip locked results or reveal a sequence.
  select remaining into slots from campaign_pool.state where singleton for update;
  if slots <= 0 then raise exception 'No eligible pool results remain'; end if;
  if slots is null or slots <> (select sum(remaining) from campaign_pool.entries) then
    raise exception 'Fixed-pool counts are inconsistent';
  end if;
  perform p.id from public.prizes p join campaign_pool.entries e on e.prize_id=p.id
    order by p.id for update of p;
  ticket := floor(random()*slots)::integer;
  for item in select outcome_id,remaining from campaign_pool.entries where remaining > 0 order by outcome_id loop
    if ticket < item.remaining then chosen := item.outcome_id; exit; end if;
    ticket := ticket - item.remaining;
  end loop;
  if chosen is null then raise exception 'No eligible pool result selected'; end if;
  select * into outcome from public.wheel_outcomes where id = chosen;
  update campaign_pool.entries set remaining=remaining-1 where outcome_id=chosen;
  update campaign_pool.state set remaining=remaining-1 where singleton;
  if outcome.prize_id is null and random() < (3.0/4.0) then
    -- $2 (40%), $3 (30%), $4 (20%) or $5 (10%), landing on that amount's slice.
    roll := floor(random()*10)::integer;
    discount_award := case when roll<4 then 200 when roll<7 then 300 when roll<9 then 400 else 500 end;
    select * into strict outcome from public.wheel_outcomes
      where label='$'||(discount_award/100)||' off' and type='loss' and prize_id is null and active;
    insert into campaign_discounts.awards(user_id,amount) values(p_user_id,discount_award);
    update public.profiles set discount_balance_cents=discount_balance_cents+discount_award where id=p_user_id;
  end if;
  if outcome.prize_id is not null then
    update public.prizes set quantity=quantity-1 where id=outcome.prize_id and active and quantity>0
      returning * into prize;
    if not found then raise exception 'Prize no longer available'; end if;
    insert into public.wins(user_id,user_email,prize,prize_id,outcome_id,retail_value,
      sponsor_name,delivery_type,delivery_instructions,status)
    values (p_user_id,person.email,prize.name,prize.id,outcome.id,prize.retail_value,
      prize.sponsor_name,prize.delivery_type,prize.delivery_instructions,'Pending') returning id into won_id;
  end if;
  update public.profiles set remaining_spins=remaining_spins-1,updated_at=now() where id=p_user_id;
  insert into public.spin_history(user_id,outcome_id,won) values (p_user_id,outcome.id,prize.id is not null);
  return jsonb_build_object('outcomeId',outcome.id,'outcomeLabel',outcome.label,
    'discountAwardCents',discount_award,'remainingSpins',person.remaining_spins-1,'won',prize.id is not null,'spinAgain',false,'winId',won_id,
    'prize',case when prize.id is null then null else jsonb_build_object('id',prize.id,
      'name',prize.name,'retailValue',prize.retail_value,'sponsor',prize.sponsor_name) end);
end $function$;

-- Discount slices can't be given results of their own in the admin page.
create or replace function public.admin_adjust_pool_entry(p_outcome_id bigint, p_remaining integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  entry campaign_pool.entries%rowtype;
  outcome public.wheel_outcomes%rowtype;
  delta integer;
  sold bigint;
  new_limit integer;
begin
  if p_remaining is null or p_remaining < 0 or p_remaining > 100000 then
    raise exception 'Enter a whole number of 0 or more';
  end if;
  lock table public.payment_logs in exclusive mode;
  perform 1 from campaign_pool.state where singleton for update;
  select * into entry from campaign_pool.entries where outcome_id = p_outcome_id for update;
  if not found then raise exception 'This outcome is not part of the spin pool'; end if;
  select * into outcome from public.wheel_outcomes where id = p_outcome_id;
  if outcome.type = 'loss' and outcome.prize_id is null
     and outcome.label in ('?', '$2 off', '$3 off', '$4 off', '$5 off') then
    raise exception 'Discount slices have no results of their own; adjust Try Again instead';
  end if;

  delta := p_remaining - entry.remaining;
  if delta = 0 then return public.fixed_pool_status(); end if;

  new_limit := campaign_pool.spin_limit() + delta;
  select coalesce(sum(spins), 0) into sold from public.payment_logs;
  if new_limit < sold then
    raise exception '% spins have already been sold, so the wheel needs at least that many results in total', sold;
  end if;

  update campaign_pool.entries
  set remaining = p_remaining, initial_count = initial_count + delta
  where outcome_id = p_outcome_id;
  update campaign_pool.state set remaining = remaining + delta where singleton;
  if entry.prize_id is not null then
    update public.prizes
    set quantity = p_remaining, original_quantity = coalesce(original_quantity, quantity) + delta
    where id = entry.prize_id;
  end if;
  return public.fixed_pool_status();
end $function$;

-- "Total spins for sale" adjusts Try Again, never a discount slice.
create or replace function public.admin_set_spin_total(p_total integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  try_again campaign_pool.entries%rowtype;
  delta integer;
begin
  if p_total is null or p_total < 0 then raise exception 'Enter a whole number of 0 or more'; end if;
  -- Take locks in the same order as admin_adjust_pool_entry (payment log, then pool state).
  lock table public.payment_logs in exclusive mode;
  perform 1 from campaign_pool.state where singleton for update;
  select e.* into try_again from campaign_pool.entries e
    join public.wheel_outcomes o on o.id = e.outcome_id
    where o.type = 'loss' and o.prize_id is null
      and o.label not in ('?', '$2 off', '$3 off', '$4 off', '$5 off')
    order by e.initial_count desc limit 1;
  if not found then raise exception 'There are no Try Again results to adjust'; end if;
  delta := p_total - campaign_pool.spin_limit();
  if try_again.remaining + delta < 0 then
    raise exception 'That is too few: only % Try Again results are left to remove, so the lowest possible total is %',
      try_again.remaining, campaign_pool.spin_limit() - try_again.remaining;
  end if;
  return public.admin_adjust_pool_entry(try_again.outcome_id, try_again.remaining + delta);
end $function$;

commit;

select label, active, created_at from public.wheel_outcomes
where label in ('?', '$2 off', '$3 off', '$4 off', '$5 off') order by created_at;
