-- Quiet room dots: "each kind once" is per check-in (docs/SPEC.md §5 Focus timer, 2026-12-10, user). The 2 minutes of
-- kinds a dot carries can span two of a viewer's check-ins, so each kind now carries the counter of the set that last
-- added it (n, beside k). A screen plays only the kinds added since the set it last played, so a task already shown is
-- never shown again because a habit came after it. Finishing a kind again moves it to the end with the new counter.
alter table public.focus_presence
  add column done_kind_seqs integer[] not null default '{}';

create or replace function public.focus_done(p_kinds text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  at constant timestamptz := now();
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if p_kinds is null or cardinality(p_kinds) = 0 or cardinality(p_kinds) > 4
     or exists (select 1 from unnest(p_kinds) k where k is null or k not in ('task', 'habit', 'routine', 'quest')) then
    raise exception 'Unknown kind' using errcode = '22023';
  end if;
  -- Kinds from the last 2 minutes keep their counter unless finished again; the new ones (each once) get the next one.
  update public.focus_presence f set
    (done_kinds, done_kind_seqs) = (
      select coalesce(array_agg(u.k order by u.s, u.o), '{}'), coalesce(array_agg(u.s order by u.s, u.o), '{}')
      from (select t.k, coalesce(t.s, f.done_seq) as s, t.i as o
            from unnest(f.done_kinds, f.done_kind_seqs) with ordinality t(k, s, i)
            where f.done_at > at - interval '2 minutes' and t.k is not null and t.k <> all (p_kinds)
            union all
            select n.k, f.done_seq + 1, 100 + min(n.o)
            from unnest(p_kinds) with ordinality n(k, o)
            group by n.k) u),
    done_seq = f.done_seq + 1,
    done_at = at
  where f.user_id = me;
end;
$$;

-- The room: a dot's k (kinds, in order) now comes with n (each kind's counter) and q (the latest counter).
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
           || case when d.recent then jsonb_build_object('k', to_jsonb(d.done_kinds), 'n', to_jsonb(d.done_kind_seqs), 'q', d.done_seq) else '{}'::jsonb end), '[]'::jsonb) into dots
  from (select left(md5(f.id::text), 8) as short_id, round(extract(epoch from f.part_ends_at - at))::integer as secs,
               f.done_kinds, f.done_kind_seqs, f.done_seq, coalesce(f.done_at > at - interval '2 minutes', false) as recent
        from public.focus_presence f
        where f.user_id <> me and f.phase <> 'wait' and f.checked_in_at > at - interval '3 minutes'
        order by md5(f.id::text) limit 40) d;

  return jsonb_build_object('dots', dots, 'together', p_phase is not null and shown and jsonb_array_length(dots) > 0);
end;
$$;
