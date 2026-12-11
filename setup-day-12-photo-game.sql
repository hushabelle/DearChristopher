-- Adds a way to mark the originals for the day 12 photo game.
-- Does not alter existing media or calendar messages.
begin;
alter table public.calendar_media
  add column if not exists is_original boolean not null default false;
-- At most one original in each of the two groups of four day 12 images.
create unique index if not exists day12_one_original_per_round
  on public.calendar_media ((case when position between 1 and 4 then 1 else 2 end))
  where day = 12 and kind = 'image' and position between 1 and 8 and is_original;
commit;
