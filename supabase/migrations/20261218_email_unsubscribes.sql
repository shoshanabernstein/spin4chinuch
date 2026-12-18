-- One-click unsubscribe (2026-12-18). People who click "Unsubscribe" in an invite email are
-- listed here, and nobody can send them another invite. Only the website's server can read
-- or change this list.

create table if not exists public.email_unsubscribes (
  email_key text primary key,
  created_at timestamptz not null default now()
);
alter table public.email_unsubscribes enable row level security;
revoke all on table public.email_unsubscribes from public, anon, authenticated;

-- Adds an address to the list (safe to call twice).
create or replace function public.unsubscribe_email(p_email text)
returns void
language sql
security definer
set search_path to ''
as $function$
  insert into public.email_unsubscribes (email_key)
  values (public.normalize_email(p_email))
  on conflict (email_key) do nothing;
$function$;
revoke all on function public.unsubscribe_email(text) from public, anon, authenticated;
grant execute on function public.unsubscribe_email(text) to service_role;

-- True when the address asked not to be emailed.
create or replace function public.is_unsubscribed(p_email text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (select 1 from public.email_unsubscribes where email_key = public.normalize_email(p_email));
$function$;
revoke all on function public.is_unsubscribed(text) from public, anon, authenticated;
grant execute on function public.is_unsubscribed(text) to service_role;
