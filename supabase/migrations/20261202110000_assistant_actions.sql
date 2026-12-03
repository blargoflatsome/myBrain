-- SPEC §10 Assistant connector, Rules: the call limits (300 an hour per assistant, 1,000 a day per person, P0429) and
-- the log of what each assistant changed (kept 30 days, shown under it on the Account page). Both tables are reached
-- only through the functions below.

-- One row per tool call, for the limits; a person's rows older than a day are removed as they make calls.
create table public.assistant_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index assistant_calls_user_idx on public.assistant_calls (user_id, created_at);
create trigger assistant_calls_set_updated_at before insert or update on public.assistant_calls
  for each row execute function public.set_updated_at();
alter table public.assistant_calls enable row level security;
revoke all on public.assistant_calls from anon, authenticated;

-- One row per change an assistant made: the tool and a one-line summary.
create table public.assistant_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 200),
  tool text not null check (char_length(tool) between 1 and 60),
  summary text not null check (char_length(summary) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index assistant_actions_user_idx on public.assistant_actions (user_id, created_at);
create trigger assistant_actions_set_updated_at before insert or update on public.assistant_actions
  for each row execute function public.set_updated_at();
alter table public.assistant_actions enable row level security;
revoke all on public.assistant_actions from anon, authenticated;

-- The connector counts each tool call before running it. Only an assistant's sign-in (its token carries client_id).
create function public.assistant_call() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := (select auth.uid());
  client constant text := (select auth.jwt() ->> 'client_id');
begin
  if me is null or client is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- One person's calls are counted one at a time, so calls sent together can't slip past the limit.
  perform pg_advisory_xact_lock(hashtextextended('assistant_call:' || me::text, 0));
  delete from public.assistant_calls c where c.user_id = me and c.created_at < now() - interval '1 day';
  if (select count(*) from public.assistant_calls c
      where c.user_id = me and c.client_id = client and c.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Too many calls from this assistant this hour' using errcode = 'P0429';
  end if;
  if (select count(*) from public.assistant_calls c where c.user_id = me) >= 1000 then
    raise exception 'Too many assistant calls today' using errcode = 'P0429';
  end if;
  insert into public.assistant_calls (user_id, client_id) values (me, client);
end;
$$;
revoke all on function public.assistant_call() from public, anon;
grant execute on function public.assistant_call() to authenticated;

-- The connector records a change it made. Only an assistant's sign-in, always under its own client_id.
create function public.assistant_log(tool text, summary text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := (select auth.uid());
  client constant text := (select auth.jwt() ->> 'client_id');
begin
  if me is null or client is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  delete from public.assistant_actions a where a.user_id = me and a.created_at < now() - interval '30 days';
  insert into public.assistant_actions (user_id, client_id, tool, summary)
  values (me, client, left(btrim(tool), 60), left(coalesce(nullif(btrim(summary), ''), tool), 300));
end;
$$;
revoke all on function public.assistant_log(text, text) from public, anon;
grant execute on function public.assistant_log(text, text) to authenticated;

-- What my assistants changed in the last 30 days, newest first, for the Account page. Not from an assistant's sign-in.
create function public.my_assistant_actions()
returns table (client_id text, tool text, summary text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.client_id, a.tool, a.summary, a.created_at from public.assistant_actions a
  where a.user_id = (select auth.uid()) and a.deleted_at is null and a.created_at > now() - interval '30 days'
    and (select auth.jwt() ->> 'client_id') is null
  order by a.created_at desc
  limit 500;
$$;
revoke all on function public.my_assistant_actions() from public, anon;
grant execute on function public.my_assistant_actions() to authenticated;
