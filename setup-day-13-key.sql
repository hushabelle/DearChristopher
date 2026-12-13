-- Run or rerun in Supabase SQL Editor to enable the day 13 lock and toggle.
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

create or replace function public.set_day_thirteen_key(enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not calendar_private.is_member('organiser') then
    raise exception using errcode = '42501', message = 'Only the organiser can change the key';
  end if;
  if enabled is null then
    raise exception 'Choose whether the key is on or off';
  end if;
  if enabled and not exists (
    select 1 from public.calendar_days where day = 13 and unlock_at <= now()
  ) then
    raise exception 'The key can be sent from day 13';
  end if;
  if enabled then
    insert into calendar_private.day_thirteen_key (id) values (true)
    on conflict (id) do nothing;
  else
    delete from calendar_private.day_thirteen_key where id;
  end if;
end;
$$;
revoke all on function public.set_day_thirteen_key(boolean) from public, anon;
grant execute on function public.set_day_thirteen_key(boolean) to authenticated;

-- Supports browsers that still have the send-only button cached.
create or replace function public.give_day_thirteen_key()
returns void language sql set search_path = '' as $$
  select public.set_day_thirteen_key(true);
$$;
revoke all on function public.give_day_thirteen_key() from public, anon;
grant execute on function public.give_day_thirteen_key() to authenticated;

notify pgrst, 'reload schema';
commit;
