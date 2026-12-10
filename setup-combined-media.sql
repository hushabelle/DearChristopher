-- Run once in the existing Supabase project's SQL Editor.
-- Copies carousel rows into one protected table. Original tables and files stay intact.
begin;

do $$
begin
  if to_regclass('public.calendar_media') is not null then
    raise exception 'calendar_media already exists. No changes were made.';
  end if;
end $$;

lock table public.calendar_photos, public.calendar_videos in share mode;

create table public.calendar_media (
  day integer not null references public.calendar_days(day),
  position integer not null check (position > 0),
  kind text not null check (kind in ('image', 'video')),
  path text not null,
  message text not null default '',
  primary key (day, position),
  constraint calendar_media_path check (
    path like ('surprises/' || day::text || '/%')
    or (day = 2 and kind = 'video' and path like 'surprises/3/%')
  )
);

alter table public.calendar_media enable row level security;
revoke all on public.calendar_media from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_media to authenticated;
create policy "members read available media" on public.calendar_media
  for select to authenticated using (
    calendar_private.is_member('organiser') or
    (calendar_private.is_member('partner') and exists (
      select 1 from public.calendar_days d
      where d.day = calendar_media.day and d.unlock_at <= now()
    ))
  );
create policy "organiser manages media" on public.calendar_media
  for all to authenticated using (calendar_private.is_member('organiser'))
  with check (calendar_private.is_member('organiser'));

-- Renumber within each day in existing position order; if a photo and video
-- shared a position, put the photo first so neither row is lost.
insert into public.calendar_media (day, position, kind, path, message)
select day, row_number() over (partition by day order by position, kind)::integer,
       kind, path, coalesce(message, '')
from (
  select day, position, 'image'::text as kind, path, message from public.calendar_photos
  union all
  select day, position, 'video'::text as kind, path, message from public.calendar_videos
) as original_media;

commit;
