-- Run in the existing project's Supabase SQL Editor after the main setup.
-- Adds carousel rows and access policies without deleting calendar data.
create table if not exists public.calendar_photos (
  day integer not null references public.calendar_days(day),
  position integer not null check (position > 0),
  path text not null,
  message text not null default '',
  primary key (day, position),
  constraint calendar_photos_path check (path like ('surprises/' || day::text || '/%'))
);
alter table public.calendar_photos enable row level security;
revoke all on public.calendar_photos from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_photos to authenticated;
drop policy if exists "members read available photos" on public.calendar_photos;
create policy "members read available photos" on public.calendar_photos
  for select to authenticated using (
    calendar_private.is_member('organiser') or
    (calendar_private.is_member('partner') and exists (
      select 1 from public.calendar_days d
      where d.day = calendar_photos.day and d.unlock_at <= now()
    ))
  );
drop policy if exists "organiser manages photos" on public.calendar_photos;
create policy "organiser manages photos" on public.calendar_photos
  for all to authenticated using (calendar_private.is_member('organiser'))
  with check (calendar_private.is_member('organiser'));

-- Preserve any photos entered using the earlier optional day 1 columns.
do $$
begin
  if (select count(*) = 4 from information_schema.columns
      where table_schema = 'public' and table_name = 'calendar_days'
      and column_name in ('media_path_2', 'message_2', 'media_path_3', 'message_3')) then
    execute $migration$
      insert into public.calendar_photos (day, position, path, message)
      select d.day, p.position, p.path, coalesce(p.message, '')
      from public.calendar_days d
      cross join lateral (values (1, d.media_path, d.message),
        (2, d.media_path_2, d.message_2), (3, d.media_path_3, d.message_3)) as p(position, path, message)
      where d.day = 1 and (d.media_path_2 is not null or d.media_path_3 is not null)
        and p.path like ('surprises/' || d.day::text || '/%')
      on conflict (day, position) do nothing
    $migration$;
  end if;
end $$;
