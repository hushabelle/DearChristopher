-- Run in the calendar project's Supabase SQL Editor to enable the day 13 lock.
begin;

create table if not exists calendar_private.day_thirteen_key (
  id boolean primary key default true check (id),
  issued_at timestamptz not null default now()
);
alter table calendar_private.day_thirteen_key enable row level security;
revoke all on table calendar_private.day_thirteen_key from public, anon, authenticated;

create or replace function calendar_private.day_thirteen_key_issued()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from calendar_private.day_thirteen_key where id);
$$;
revoke all on function calendar_private.day_thirteen_key_issued() from public, anon;
grant execute on function calendar_private.day_thirteen_key_issued() to authenticated;

-- Existing rules consult calendar_days before exposing the day's media
-- or accepting an open, so the same gate covers those paths.
drop policy if exists "day thirteen requires the birthday key" on public.calendar_days;
create policy "day thirteen requires the birthday key" on public.calendar_days
  as restrictive for select to authenticated using (
    day <> 13
    or (select calendar_private.is_member('organiser'))
    or (select calendar_private.day_thirteen_key_issued())
  );

create or replace function public.day_thirteen_key_status()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not calendar_private.is_member() then null
    when not exists (
      select 1 from public.calendar_days where day = 13 and unlock_at <= now()
    ) then 'before_date'
    when calendar_private.day_thirteen_key_issued() then 'key'
    else 'locked'
  end;
$$;
revoke all on function public.day_thirteen_key_status() from public, anon;
grant execute on function public.day_thirteen_key_status() to authenticated;

create or replace function public.give_day_thirteen_key()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not calendar_private.is_member('organiser') then
    raise exception using errcode = '42501', message = 'Only the organiser can give the key';
  end if;
  if not exists (
    select 1 from public.calendar_days where day = 13 and unlock_at <= now()
  ) then
    raise exception 'The key can be sent from day 13';
  end if;
  insert into calendar_private.day_thirteen_key (id) values (true)
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.give_day_thirteen_key() from public, anon;
grant execute on function public.give_day_thirteen_key() to authenticated;

notify pgrst, 'reload schema';
commit;
