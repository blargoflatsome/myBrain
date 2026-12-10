-- Quiet room dots glow in a colour for what that person just finished (docs/SPEC.md §5 Focus timer, 2026-12-09, user):
-- a task, habit, routine or quest. Only the kind ever leaves the server (never a title, a name or a count), and only for
-- people in the room (timer running, Show me in the focus room on). Additive: focus_room and tv_focus_room keep their
-- signatures, and an older app just ignores the new fields.
alter table public.focus_presence
  add column done_kinds text[] not null default '{}',
  add column done_seq integer not null default 0,
  add column done_at timestamptz;

-- Say what I just finished. With no row of mine in the room (no timer running, or the room setting off) it does nothing.
-- Kinds finished within the last 2 minutes pile up (each kind once, in the order they happened); older ones are replaced.
create function public.focus_done(p_kinds text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  at constant timestamptz := now();
  kinds text[];
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if p_kinds is null or cardinality(p_kinds) = 0 or cardinality(p_kinds) > 4
     or exists (select 1 from unnest(p_kinds) k where k is null or k not in ('task', 'habit', 'routine', 'quest')) then
    raise exception 'Unknown kind' using errcode = '22023';
  end if;
  update public.focus_presence f set
    done_kinds = (select coalesce(array_agg(u.k order by u.o), '{}')
                  from (select t.k, min(t.o) as o
                        from unnest(case when f.done_at > at - interval '2 minutes' then f.done_kinds || p_kinds else p_kinds end)
                             with ordinality t(k, o)
                        group by t.k) u),
    done_seq = f.done_seq + 1,
    done_at = at
  where f.user_id = me;
end;
$$;
revoke all on function public.focus_done(text[]) from public, anon;
grant execute on function public.focus_done(text[]) to authenticated;

-- The room: a dot now carries k (kinds, in order) and q (a counter that goes up with each new set) while the person
-- finished something in the last 2 minutes, so a screen plays each set once.
create or replace function public.focus_room_as(me uuid, p_phase text, p_ends_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  at constant timestamptz := now();
  shown boolean;
  dots jsonb;
begin
  if p_phase is not null then
    if p_phase not in ('work', 'short', 'long') then raise exception 'Unknown part' using errcode = '22023'; end if;
    if p_ends_at is null or p_ends_at < at - interval '5 minutes' or p_ends_at > at + interval '1 hour' then
      raise exception 'Part end out of range' using errcode = '22023';
    end if;
  end if;
  select coalesce((select p.focus_room from public.profiles p where p.user_id = me), true) into shown;

  if p_phase is not null and shown then
    insert into public.focus_presence (user_id, phase, part_ends_at, checked_in_at) values (me, p_phase, p_ends_at, at)
    on conflict (user_id) do update set phase = excluded.phase, part_ends_at = excluded.part_ends_at, checked_in_at = at;
  elsif p_phase is not null then
    delete from public.focus_presence where user_id = me;
  end if;

  -- Ordered by a hash of the row id, so the same 40 stay on screen from one check-in to the next.
  select coalesce(jsonb_agg(
           jsonb_build_object('id', d.short_id, 's', d.secs)
           || case when d.recent then jsonb_build_object('k', to_jsonb(d.done_kinds), 'q', d.done_seq) else '{}'::jsonb end), '[]'::jsonb) into dots
  from (select left(md5(f.id::text), 8) as short_id, round(extract(epoch from f.part_ends_at - at))::integer as secs,
               f.done_kinds, f.done_seq, coalesce(f.done_at > at - interval '2 minutes', false) as recent
        from public.focus_presence f
        where f.user_id <> me and f.phase <> 'wait' and f.checked_in_at > at - interval '3 minutes'
        order by md5(f.id::text) limit 40) d;

  return jsonb_build_object('dots', dots, 'together', p_phase is not null and shown and jsonb_array_length(dots) > 0);
end;
$$;
