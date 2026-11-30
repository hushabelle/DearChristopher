-- Run once in the existing calendar project's Supabase SQL Editor.
-- This adds optional fields to the existing table without changing its rows.
alter table public.calendar_days
  add column if not exists media_path_2 text,
  add column if not exists message_2 text,
  add column if not exists media_path_3 text,
  add column if not exists message_3 text;
