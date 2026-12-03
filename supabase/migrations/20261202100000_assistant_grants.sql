-- SPEC §10 Assistant connector: what each assistant I've allowed may do, chosen on the consent page. Disconnect
-- soft-deletes the row (a new connection makes a new row). Only the functions below reach the table.
create table public.assistant_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 200),
  client_name text not null check (char_length(client_name) between 1 and 200),
  can_write boolean not null default true,
  can_delete boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- One live choice per assistant; the index also serves every lookup (user, client).
create unique index assistant_grants_live_idx on public.assistant_grants (user_id, client_id) where deleted_at is null;
create index assistant_grants_user_idx on public.assistant_grants (user_id);
create trigger assistant_grants_set_updated_at before insert or update on public.assistant_grants
  for each row execute function public.set_updated_at();

alter table public.assistant_grants enable row level security;
revoke all on public.assistant_grants from anon, authenticated;

-- The consent page saves my choice for an assistant (replacing an earlier live one). Refused from an assistant's own
-- sign-in (its token carries client_id), so an assistant can never widen what it may do.
create function public.save_assistant_grant(client text, client_name text, can_write boolean, can_delete boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or (select auth.jwt() ->> 'client_id') is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if char_length(coalesce(client, '')) not between 1 and 200 then
    raise exception 'Bad assistant' using errcode = '22023';
  end if;
  update public.assistant_grants g set deleted_at = now()
  where g.user_id = me and g.client_id = client and g.deleted_at is null;
  insert into public.assistant_grants (user_id, client_id, client_name, can_write, can_delete)
  values (me, client, left(coalesce(nullif(btrim(client_name), ''), 'Assistant'), 200), can_write, can_delete);
end;
$$;
revoke all on function public.save_assistant_grant(text, text, boolean, boolean) from public, anon;
grant execute on function public.save_assistant_grant(text, text, boolean, boolean) to authenticated;

-- True when I already have a live choice for this assistant (the consent page skips the question for one I allowed).
create function public.has_assistant_grant(client text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.jwt() ->> 'client_id') is null and exists (
    select 1 from public.assistant_grants g
    where g.user_id = (select auth.uid()) and g.client_id = client and g.deleted_at is null
  );
$$;
revoke all on function public.has_assistant_grant(text) from public, anon;
grant execute on function public.has_assistant_grant(text) to authenticated;

-- Connected assistants on the Account page. Not readable from an assistant's sign-in.
create function public.my_assistants()
returns table (client_id text, client_name text, can_write boolean, can_delete boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.client_id, g.client_name, g.can_write, g.can_delete, g.created_at from public.assistant_grants g
  where g.user_id = (select auth.uid()) and g.deleted_at is null and (select auth.jwt() ->> 'client_id') is null
  order by g.created_at desc;
$$;
revoke all on function public.my_assistants() from public, anon;
grant execute on function public.my_assistants() to authenticated;

-- Disconnect: my choice ends, so the connector refuses the assistant's next call.
create function public.disconnect_assistant(client text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.jwt() ->> 'client_id') is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.assistant_grants g set deleted_at = now()
  where g.user_id = (select auth.uid()) and g.client_id = client and g.deleted_at is null;
end;
$$;
revoke all on function public.disconnect_assistant(text) from public, anon;
grant execute on function public.disconnect_assistant(text) to authenticated;

-- The connector asks what the calling assistant may do: only its own choice (the token's client_id), none for an
-- ordinary app sign-in.
create function public.assistant_grant()
returns table (client_name text, can_write boolean, can_delete boolean)
language sql stable security definer set search_path = '' as $$
  select g.client_name, g.can_write, g.can_delete from public.assistant_grants g
  where g.user_id = (select auth.uid()) and g.client_id = (select auth.jwt() ->> 'client_id') and g.deleted_at is null;
$$;
revoke all on function public.assistant_grant() from public, anon;
grant execute on function public.assistant_grant() to authenticated;
