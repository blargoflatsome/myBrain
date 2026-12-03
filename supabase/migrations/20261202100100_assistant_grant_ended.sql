-- SPEC §10 Assistant connector: the connector tells "never chose" (an assistant Supabase let straight through, which
-- may only see my things) from "disconnected" (refused). Returns my live choice, or one ended row after Disconnect.
drop function public.assistant_grant();
create function public.assistant_grant()
returns table (client_name text, can_write boolean, can_delete boolean, ended boolean)
language sql stable security definer set search_path = '' as $$
  select g.client_name, g.can_write, g.can_delete, g.deleted_at is not null from public.assistant_grants g
  where g.user_id = (select auth.uid()) and g.client_id = (select auth.jwt() ->> 'client_id')
  order by g.deleted_at is null desc, g.created_at desc
  limit 1;
$$;
revoke all on function public.assistant_grant() from public, anon;
grant execute on function public.assistant_grant() to authenticated;
