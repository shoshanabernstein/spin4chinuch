-- Optional per-prize instructions added to the winner's "You won!" email
-- (e.g. "create an account on the vendor's site with this email").
alter table public.prizes add column if not exists winner_note text;
