-- SplitEasy cloud sync: run once in Supabase → SQL Editor → New query → Run
create table if not exists public.records (
  space   text   not null,
  kind    text   not null,
  id      text   not null,
  data    jsonb  not null,
  updated bigint not null default 0,
  srv     bigint not null default 0,
  primary key (space, kind, id)
);
create index if not exists records_space_srv on public.records (space, srv);

-- server stamps every write; older edits never overwrite newer ones
create or replace function public.records_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated < old.updated then return null; end if;
  new.srv := (extract(epoch from clock_timestamp()) * 1000000)::bigint;
  return new;
end $$;
drop trigger if exists records_guard on public.records;
create trigger records_guard before insert or update on public.records
  for each row execute function public.records_guard();

-- only people who know the space code (sent as x-space header) can read/write that space
alter table public.records enable row level security;
drop policy if exists "space access" on public.records;
create policy "space access" on public.records for all to anon, authenticated
  using      (space = coalesce(current_setting('request.headers', true)::json ->> 'x-space', ''))
  with check (space = coalesce(current_setting('request.headers', true)::json ->> 'x-space', ''));
grant select, insert, update on public.records to anon, authenticated;
