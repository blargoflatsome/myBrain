-- A High task's own reminder set for later the same day still rings after that day's deadline alert was sent or cancelled
-- (SPEC §5 Tasks, Due by): both keep one reminder_state row a day, so what happened before the reminder's time doesn't count.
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
           '/habits'::text as url, null::text as detail, pq.in_quiet, pq.silence_priority,
           -- When a High task's own reminder rings that day; empty for the rest.
           null::timestamptz as rings_at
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
    select r.user_id, 'routine', r.id, r.title, false, pq.d, '/routines/' || r.id || '/run', null, pq.in_quiet, pq.silence_priority, null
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
    select tk.user_id, 'task', tk.id, tk.title, true, pq.d, '/tasks', null, pq.in_quiet, pq.silence_priority,
           (pq.d + tk.reminder_time) at time zone pq.timezone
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
    -- Due-by deadlines (SPEC §5 Tasks, Due by): at 9:00 am, a bell the chosen days before, a priority reminder on the day,
    -- and a bell each day it's overdue. Not on a day the task's own reminder (above) rings, so a task has one alert a day
    -- at most, and not when the deadline was only set after 9:00 am that day, so saving never sets one off at once.
    select tk.user_id, 'task', tk.id, tk.title, tk.due_by = pq.d, pq.d, '/tasks?task=' || tk.id,
           case when tk.due_by = pq.d then 'due' when tk.due_by < pq.d then 'overdue' else 'in ' || (tk.due_by - pq.d) end,
           pq.in_quiet, pq.silence_priority, null
    from public.tasks tk
    join people_q pq on pq.user_id = tk.user_id
    where tk.deleted_at is null
      and tk.status = 'open'
      and tk.due_by is not null
      and (tk.due_by <= pq.d
        or (coalesce(tk.due_by_warn_days, 3) > 0 and tk.due_by - coalesce(tk.due_by_warn_days, 3) = pq.d))
      and pq.t >= '09:00'::time
      and (tk.due_by_set_at is null or tk.due_by_set_at < (pq.d + '09:00'::time) at time zone pq.timezone)
      and not (tk.priority = 3 and tk.reminder_time is not null and tk.due_date is not null and tk.due_date <= pq.d)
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
           pq.in_quiet, pq.silence_priority, null
    from people_q pq
    cross join lateral (
      select count(*)::integer as n,
             array_agg(case when char_length(li.name) > 60 then left(li.name, 59) || '…' else li.name end
                       order by li.ord, li.name) as names
      from (
        select case when tk.priority = 3 then 1 else 2 end as ord, tk.title as name from public.tasks tk
          where tk.user_id = pq.user_id and tk.deleted_at is null and tk.status = 'open'
            and (tk.due_date <= pq.d or tk.due_by <= pq.d + 1)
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
           pq.in_quiet, pq.silence_priority, null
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
    and (s.cancelled_at is null or s.cancelled_at < c.rings_at)
    and (s.snoozed_until is null or s.snoozed_until <= at)
    and (s.last_sent_at is null or s.last_sent_at < c.rings_at or (s.snoozed_until is not null and s.last_sent_at < s.snoozed_until));
$$;
