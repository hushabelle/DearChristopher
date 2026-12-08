-- Run in the existing calendar project's Supabase SQL Editor after the main setup.
-- Adds one private day 9 song response without modifying calendar days or media.
begin;
create table if not exists public.calendar_song_swaps (
  day integer primary key references public.calendar_days(day) check (day = 9),
  submitted_by uuid not null references auth.users(id),
  spotify_url text not null check (spotify_url ~ '^https://open[.]spotify[.]com/track/[A-Za-z0-9]{22}$'),
  message text not null default '' check (char_length(message) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.calendar_song_swaps enable row level security;
revoke all on public.calendar_song_swaps from public, anon, authenticated;
grant select, insert, update on public.calendar_song_swaps to authenticated;
drop policy if exists "members read available song swap" on public.calendar_song_swaps;
create policy "members read available song swap" on public.calendar_song_swaps
  for select to authenticated using (
    calendar_private.is_member('organiser') or
    (calendar_private.is_member('partner') and exists (
      select 1 from public.calendar_days d
      where d.day = calendar_song_swaps.day and d.unlock_at <= now()
    ))
  );
drop policy if exists "partner submits song swap" on public.calendar_song_swaps;
create policy "partner submits song swap" on public.calendar_song_swaps
  for insert to authenticated with check (
    calendar_private.is_member('partner') and submitted_by = (select auth.uid())
    and exists (select 1 from public.calendar_days d where d.day = calendar_song_swaps.day and d.unlock_at <= now())
  );
drop policy if exists "partner updates own song swap" on public.calendar_song_swaps;
create policy "partner updates own song swap" on public.calendar_song_swaps
  for update to authenticated using (
    calendar_private.is_member('partner') and submitted_by = (select auth.uid())
    and exists (select 1 from public.calendar_days d where d.day = calendar_song_swaps.day and d.unlock_at <= now())
  ) with check (
    calendar_private.is_member('partner') and submitted_by = (select auth.uid())
    and exists (select 1 from public.calendar_days d where d.day = calendar_song_swaps.day and d.unlock_at <= now())
  );
commit;
