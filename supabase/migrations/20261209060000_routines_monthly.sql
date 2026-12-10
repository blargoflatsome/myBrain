-- Routines can repeat every month (SPEC §5 Routines, 2026-12-09, user: "allow routines to be scheduled monthly ... the
-- same as Habits"): on the start date's day of the month, a 29th-31st falling on a shorter month's last day. The
-- reminders use the same rule as habits (`habit_on`), and the TV's snapshot carries the flag.
alter table public.routines add column monthly boolean not null default false;

create or replace function public.due_reminders(at timestamptz default now())
returns table (
  user_id uuid,
  kind text,
  item_id uuid,
  title text,
  is_priority boolean,
  local_date date,
  url text,
  detail text
)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.user_id,
           p.timezone,
           (at at time zone p.timezone)::date as d,
           (at at time zone p.timezone)::time as t,
           p.quiet_hours_start as qs,
           p.quiet_hours_end as qe,
           p.quiet_hours_silence_priority as silence_priority,
           p.evening_reminder_time as evening_time,
           (at at time zone p.timezone)::timestamp as now_local
    from public.profiles p
    where p.deleted_at is null
  ),
  people_q as (
    select *,
           case
             when qs is null or qe is null then false
             when qs <= qe then t >= qs and t < qe
             else t >= qs or t < qe
           end as in_quiet
    from people
  ),
  candidates as (
    select h.user_id, 'habit'::text as kind, h.id as item_id, h.title, h.is_priority, pq.d as local_date,
           '/habits'::text as url, null::text as detail, pq.in_quiet, pq.silence_priority
    from public.habits h
    join people_q pq on pq.user_id = h.user_id
    where h.deleted_at is null
      and h.notify_time is not null
      and pq.t >= h.notify_time
      and public.habit_on(h.start_date, h.weekdays, h.week_interval, h.monthly, pq.d)
      and not exists (
        select 1 from public.habit_logs l
        where l.habit_id = h.id and l.date = pq.d and l.deleted_at is null and l.status = 'completed'
      )
      -- Pause all streaks (SPEC §5 Habits): no habit reminders on paused days.
      and not exists (
        select 1 from public.habit_pauses hp
        where hp.user_id = h.user_id and hp.deleted_at is null
          and hp.start_date <= pq.d and (hp.end_date is null or hp.end_date >= pq.d)
      )
    union all
    select r.user_id, 'routine', r.id, r.title, false, pq.d, '/routines/' || r.id || '/run', null, pq.in_quiet, pq.silence_priority
    from public.routines r
    join people_q pq on pq.user_id = r.user_id
    where r.deleted_at is null
      and r.notify_time is not null
      and pq.t >= r.notify_time
      and r.weekdays is not null
      and public.habit_on(r.start_date, r.weekdays, r.week_interval, r.monthly, pq.d)
      and not exists (
        select 1 from public.routine_runs run
        where run.routine_id = r.id and run.date = pq.d and run.deleted_at is null and run.finished_at is not null
      )
    union all
    -- High tasks with a reminder (SPEC §5 High-priority tasks, 2026-11-18): on the task's day, and each later day
    -- while it carries over and is still open.
    select tk.user_id, 'task', tk.id, tk.title, true, pq.d, '/tasks', null, pq.in_quiet, pq.silence_priority
    from public.tasks tk
    join people_q pq on pq.user_id = tk.user_id
    where tk.deleted_at is null
      and tk.status = 'open'
      and tk.priority = 3
      and tk.reminder_time is not null
      and tk.due_date is not null
      and tk.due_date <= pq.d
      and pq.t >= tk.reminder_time
    union all
    -- The evening reminder (SPEC §5 Journal): once a day at my chosen time, if anything for today is still left. The
    -- detail is how many, a newline, then up to 3 of their names ("Call mom, Water plants and 2 more"). Today's
    -- journal counts when it has no writing (has_writing, since a locked journal's writing is encrypted).
    select pq.user_id, 'evening', pq.user_id, 'Evening check-in', false, pq.d, '/',
           left_today.n::text || E'\n' || case
             when left_today.n > 3 then array_to_string(left_today.names[1:3], ', ') || ' and ' || (left_today.n - 3) || ' more'
             when left_today.n = 1 then left_today.names[1]
             else array_to_string(left_today.names[1:left_today.n - 1], ', ') || ' and ' || left_today.names[left_today.n]
           end,
           pq.in_quiet, pq.silence_priority
    from people_q pq
    cross join lateral (
      select count(*)::integer as n,
             array_agg(case when char_length(li.name) > 60 then left(li.name, 59) || '…' else li.name end
                       order by li.ord, li.name) as names
      from (
        select case when tk.priority = 3 then 1 else 2 end as ord, tk.title as name from public.tasks tk
          where tk.user_id = pq.user_id and tk.deleted_at is null and tk.status = 'open'
            and tk.due_date is not null and tk.due_date <= pq.d
        union all
        select 3, r.title from public.routines r
          where r.user_id = pq.user_id and r.deleted_at is null
            and r.weekdays is not null
            and public.habit_on(r.start_date, r.weekdays, r.week_interval, r.monthly, pq.d)
            and not exists (
              select 1 from public.routine_runs run
              where run.routine_id = r.id and run.date = pq.d and run.deleted_at is null and run.finished_at is not null)
        union all
        select 4, h.title from public.habits h
          where h.user_id = pq.user_id and h.deleted_at is null
            and public.habit_on(h.start_date, h.weekdays, h.week_interval, h.monthly, pq.d)
            and not exists (
              select 1 from public.habit_logs l
              where l.habit_id = h.id and l.date = pq.d and l.deleted_at is null and l.status = 'completed')
            and not exists (
              select 1 from public.habit_pauses hp
              where hp.user_id = h.user_id and hp.deleted_at is null
                and hp.start_date <= pq.d and (hp.end_date is null or hp.end_date >= pq.d))
        union all
        select 5, 'your journal' where not exists (
          select 1 from public.journal_entries j
          where j.user_id = pq.user_id and j.date = pq.d and j.deleted_at is null and j.has_writing)
      ) li
    ) left_today
    where pq.evening_time is not null
      and pq.t >= pq.evening_time
      and left_today.n > 0
    union all
    -- My own events (SPEC §5 Calendar and reminders): today's and tomorrow's occurrences, reminded the chosen
    -- number of minutes before they start (all-day events count from 9:00 am). Sent within 15 minutes of the
    -- start at the latest, so an event created after its reminder time still gets one if it has not started.
    select e.user_id, 'event', e.id, e.title, false, o.od,
           '/calendar?date=' || to_char(o.od, 'YYYY-MM-DD'),
           case when e.start_time is null then null else to_char(e.start_time, 'FMHH12:MI am') end,
           pq.in_quiet, pq.silence_priority
    from public.events e
    join people_q pq on pq.user_id = e.user_id
    cross join lateral (values (pq.d), (pq.d + 1)) as o(od)
    where e.deleted_at is null
      and e.reminder_minutes is not null
      and public.event_occurs_on(e.start_date, e.repeat, o.od)
      and pq.now_local >= (o.od + coalesce(e.start_time, '09:00'::time)) - make_interval(mins => e.reminder_minutes)
      and pq.now_local < (o.od + coalesce(e.start_time, '09:00'::time)) + interval '15 minutes'
  )
  select c.user_id, c.kind, c.item_id, c.title, c.is_priority, c.local_date, c.url, c.detail
  from candidates c
  left join public.reminder_state s
    on s.kind = c.kind and s.item_id = c.item_id and s.date = c.local_date and s.deleted_at is null
  where (not c.in_quiet or (c.is_priority and not c.silence_priority))
    and s.cancelled_at is null
    and (s.snoozed_until is null or s.snoozed_until <= at)
    and (s.last_sent_at is null or (s.snoozed_until is not null and s.last_sent_at < s.snoozed_until));
$$;

create or replace function public.tv_snapshot(device_key text, from_date date, to_date date, today date, logs_since timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
  run_ids uuid[];
begin
  -- An unpaired key raises 28000, so the TV goes back to pairing.
  me := public.tv_owner(device_key);
  perform public.mark_active(me);
  -- The calendar shows at most six weeks; today may be far from them while I look at another month.
  if from_date is null or to_date is null or today is null or to_date < from_date or to_date - from_date > 42 then
    raise exception 'TV snapshot range not allowed' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct y.id), '{}') into run_ids from (
    select u.id from public.routine_runs u where u.user_id = me and u.deleted_at is null and u.date = today
    union
    select x.id from public.routines r
    cross join lateral (
      (select u.id from public.routine_runs u
        where u.routine_id = r.id and u.user_id = me and u.deleted_at is null and u.finished_at is null
        order by u.started_at desc limit 1)
      union all
      (select u.id from public.routine_runs u
        where u.routine_id = r.id and u.user_id = me and u.deleted_at is null and u.finished_at is not null
        order by u.finished_at desc limit 1)) x
    where r.user_id = me and r.deleted_at is null and r.weekdays is null) y;
  return jsonb_build_object(
    'me', me,
    'now', now(),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'due_date', t.due_date, 'priority', t.priority, 'status', t.status,
        'completed_at', t.completed_at, 'cleared_at', t.cleared_at, 'reminder_time', t.reminder_time,
        'source', t.source, 'created_at', t.created_at, 'deleted_at', null,
        'parent_id', t.parent_id, 'parent_title', (select p.title from public.tasks p where p.id = t.parent_id)))
      from public.tasks t
      where t.user_id = me and t.deleted_at is null and t.status <> 'cancelled' and t.due_date is not null
        and ((t.due_date between from_date and to_date)
          or (t.status = 'open' and t.due_date <= today)
          or (t.status = 'done' and t.completed_at >= today - 1))), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'user_id', e.user_id, 'title', e.title, 'start_date', e.start_date, 'start_time', e.start_time,
        'end_date', e.end_date, 'end_time', e.end_time, 'repeat', e.repeat, 'reminder_minutes', null,
        'cancelled_at', e.cancelled_at, 'deleted_at', null))
      from public.events e
      where e.deleted_at is null and e.start_date <= greatest(to_date, today)
        and (e.repeat <> 'never' or e.end_date >= least(from_date, today))
        and (e.user_id = me or exists (
          select 1 from public.event_invites i join public.invite_recipients r on r.invite_id = i.id
          where i.event_id = e.id and r.user_id = me and i.deleted_at is null))), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'event_id', i.event_id, 'response', i.response, 'deleted_at', null))
      from public.event_invites i join public.invite_recipients r on r.invite_id = i.id
      where r.user_id = me and i.deleted_at is null), '[]'::jsonb),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id, 'title', h.title, 'notify_time', h.notify_time, 'timer_minutes', h.timer_minutes,
        'weekdays', h.weekdays, 'start_date', h.start_date, 'is_priority', h.is_priority,
        'week_interval', h.week_interval, 'monthly', h.monthly, 'created_at', h.created_at, 'deleted_at', null))
      from public.habits h where h.user_id = me and h.deleted_at is null), '[]'::jsonb),
    -- With logs_since, deleted logs come too, so the TV can drop its copy.
    'habit_logs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'habit_id', l.habit_id, 'date', l.date, 'status', l.status, 'completed_at', l.completed_at,
        'updated_at', l.updated_at, 'deleted_at', l.deleted_at))
      from public.habit_logs l
      where l.user_id = me
        and (case when logs_since is null then l.deleted_at is null else l.updated_at > logs_since end)), '[]'::jsonb),
    'habit_pauses', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'start_date', p.start_date, 'end_date', p.end_date, 'deleted_at', null))
      from public.habit_pauses p where p.user_id = me and p.deleted_at is null), '[]'::jsonb),
    'routines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'title', r.title, 'notify_time', r.notify_time, 'weekdays', r.weekdays, 'start_date', r.start_date,
        'week_interval', r.week_interval, 'monthly', r.monthly, 'deleted_at', null))
      from public.routines r where r.user_id = me and r.deleted_at is null), '[]'::jsonb),
    -- Today's runs; a run-anytime routine carries over days, so also its latest open run and its latest finished one
    -- (Resume goes back to its skips).
    'routine_runs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'routine_id', u.routine_id, 'date', u.date, 'started_at', u.started_at,
        'finished_at', u.finished_at, 'deleted_at', null))
      from public.routine_runs u where u.id = any(run_ids)), '[]'::jsonb),
    'routine_steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'routine_id', s.routine_id, 'position', s.position, 'title', s.title, 'habit_id', s.habit_id,
        'start_date', s.start_date, 'deleted_at', null))
      from public.routine_steps s join public.routines r on r.id = s.routine_id
      where s.user_id = me and s.deleted_at is null and r.deleted_at is null), '[]'::jsonb),
    'routine_step_logs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'run_id', l.run_id, 'step_id', l.step_id, 'status', l.status, 'logged_at', l.logged_at, 'deleted_at', null))
      from public.routine_step_logs l
      where l.user_id = me and l.deleted_at is null and l.run_id = any(run_ids)), '[]'::jsonb),
    'orphans', (select count(*) from public.inbox o where o.user_id = me and o.deleted_at is null),
    'wrote_today', exists (
      select 1 from public.journal_entries j
      where j.user_id = me and j.date = today and not j.auto and j.has_writing and j.deleted_at is null),
    'journal_time', (select p.evening_reminder_time from public.profiles p where p.user_id = me)
  );
end;
$$;
