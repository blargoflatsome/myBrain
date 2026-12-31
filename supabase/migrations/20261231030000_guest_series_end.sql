-- SPEC §5 Shared events, §10 Connections (2026-12-31): guests learn when a repeating event ends (events.repeat_until).

-- A guest's link works until 30 days after the event; for a repeating event, 30 days after its last date, or, when it
-- has none, a year after the last answer. Only the last date is new.
create or replace function public.guest_link_expired(inv public.event_invites) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when e.repeat = 'never' then e.end_date + 30 < current_date
              when e.repeat_until is not null then e.repeat_until + (e.end_date - e.start_date) + 30 < current_date
              else coalesce(inv.responded_at, inv.created_at) < now() - interval '1 year' end
  from public.events e where e.id = inv.event_id;
$$;

-- It gives one more column, so it has to be made again; the rest is as it was.
-- safe for main: made again in this same step with the same name and arguments, and main ignores the extra column.
drop function public.guest_invite(uuid, text);
create function public.guest_invite(invite uuid, token text)
returns table (host_name text, guest_name text, title text, notes text, start_date date, start_time time, end_date date, end_time time,
               repeat text, timezone text, response text, cancelled boolean, passed boolean, repeat_until date)
language sql stable security definer set search_path = '' as $$
  select i.host_name, i.name, e.title, e.notes, e.start_date, e.start_time, e.end_date, e.end_time, e.repeat, p.timezone, i.response,
         e.cancelled_at is not null, coalesce(public.guest_link_expired(i), false), e.repeat_until
  from public.guest_invite_any(invite, token) i
  join public.events e on e.id = i.event_id and e.deleted_at is null
  join public.profiles p on p.user_id = e.user_id and p.deleted_at is null;
$$;
revoke all on function public.guest_invite(uuid, text) from public;
grant execute on function public.guest_invite(uuid, text) to anon, authenticated;
