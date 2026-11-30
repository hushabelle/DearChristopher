-- Run in the existing calendar project's Supabase SQL Editor.
-- This adds a table without changing existing days, media or progress.
create table if not exists public.calendar_photo_messages (
  day integer not null references public.calendar_days(day),
  path text not null,
  message text not null default '',
  primary key (day, path),
  constraint calendar_photo_message_path check (path like ('surprises/' || day::text || '/%'))
);
alter table public.calendar_photo_messages enable row level security;
revoke all on public.calendar_photo_messages from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_photo_messages to authenticated;
drop policy if exists "members read available photo messages" on public.calendar_photo_messages;
create policy "members read available photo messages" on public.calendar_photo_messages
  for select to authenticated using (
    calendar_private.is_member('organiser') or
    (calendar_private.is_member('partner') and exists (
      select 1 from public.calendar_days d
      where d.day = calendar_photo_messages.day and d.unlock_at <= now()
    ))
  );
drop policy if exists "organiser manages photo messages" on public.calendar_photo_messages;
create policy "organiser manages photo messages" on public.calendar_photo_messages
  for all to authenticated using (calendar_private.is_member('organiser'))
  with check (calendar_private.is_member('organiser'));
