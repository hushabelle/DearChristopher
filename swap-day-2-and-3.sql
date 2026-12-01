-- Run once in the existing Supabase project's SQL Editor.
-- Retains a private backup of the original rows; does not change unlock dates,
-- door progress, uploaded photos, or stored video files.
begin;

create table if not exists calendar_private.day_2_3_swap_backup (
  id boolean primary key default true check (id),
  rows_before jsonb not null,
  saved_at timestamptz not null default now()
);
alter table calendar_private.day_2_3_swap_backup enable row level security;
revoke all on calendar_private.day_2_3_swap_backup from public, anon, authenticated;

do $$
begin
  if exists (select 1 from calendar_private.day_2_3_swap_backup where id)
     or not exists (select 1 from public.calendar_days where day = 2)
     or not exists (select 1 from public.calendar_days where day = 3 and type = 'video'
                    and media_path like 'surprises/3/%') then
    raise exception 'The swap was already applied, or the expected rows were not found. No changes were made.';
  end if;
end $$;

insert into calendar_private.day_2_3_swap_backup (id, rows_before)
select true, jsonb_object_agg(day::text, to_jsonb(d)) from public.calendar_days d where day in (2, 3);

create table if not exists public.calendar_videos (
  day integer not null references public.calendar_days(day),
  position integer not null check (position > 0),
  path text not null,
  message text not null default '',
  primary key (day, position),
  constraint calendar_videos_path check (
    path like ('surprises/' || day::text || '/%') or (day = 2 and path like 'surprises/3/%')
  )
);
alter table public.calendar_videos enable row level security;
revoke all on public.calendar_videos from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_videos to authenticated;
drop policy if exists "members read available videos" on public.calendar_videos;
create policy "members read available videos" on public.calendar_videos
  for select to authenticated using (
    calendar_private.is_member('organiser') or
    (calendar_private.is_member('partner') and exists (
      select 1 from public.calendar_days d
      where d.day = calendar_videos.day and d.unlock_at <= now()
    ))
  );
drop policy if exists "organiser manages videos" on public.calendar_videos;
create policy "organiser manages videos" on public.calendar_videos
  for all to authenticated using (calendar_private.is_member('organiser'))
  with check (calendar_private.is_member('organiser'));

-- Put the original day 3 video into position 1, keeping any existing carousel row.
insert into public.calendar_videos (day, position, path, message)
select 2, 1, media_path, message from public.calendar_days where day = 3
on conflict (day, position) do nothing;

update public.calendar_days as target
set type = 'video', title = source.title, message = source.message,
    media_path = source.media_path, spotify_url = source.spotify_url
from public.calendar_days as source where target.day = 2 and source.day = 3;

update public.calendar_days
set type = 'message', title = 'A little word search', message = '',
    media_path = null, spotify_url = null
where day = 3;

-- Allow only the exact carousel videos listed for unlocked day 2 to be read
-- from the old day 3 folder. Other day 3 files remain locked until day 3.
drop policy if exists "partner reads day 2 videos from day 3 folder" on storage.objects;
create policy "partner reads day 2 videos from day 3 folder" on storage.objects
  for select to authenticated using (
    bucket_id = 'calendar-media' and name like 'surprises/3/%'
    and calendar_private.is_member('partner')
    and exists (
      select 1 from public.calendar_videos v
      join public.calendar_days d on d.day = v.day
      where v.day = 2 and d.unlock_at <= now() and v.path = storage.objects.name
    )
  );
commit;
