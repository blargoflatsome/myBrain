-- The lifetime tally's cutoff waits for events I'm invited to as well (SPEC §4 Keeping the database small, Devices
-- match the server): a host's deleted event the nightly batch left behind still holds my invitation (a dropped one
-- rules out its month for Adulting), so my devices must not treat it as counted until it is removed and counted.
-- Only the cutoff's last check is new; the rest of tidy_trophy_rows() is unchanged.

create or replace function public.tidy_trophy_rows(
  deleted_cutoff timestamptz default now() - interval '90 days',
  finished_cutoff timestamptz default now() - interval '1 year',
  batch integer default 5000
) returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Tasks: a deleted one counted as created; a live done one as created and finished; a live cancelled one as created.
  with doomed as (
    select t.id, t.user_id, (t.deleted_at is null and t.status = 'done') as finished from public.tasks t
    where t.deleted_at < deleted_cutoff
       or (t.deleted_at is null and t.status = 'done' and t.completed_at < finished_cutoff)
       or (t.deleted_at is null and t.status = 'cancelled' and t.updated_at < finished_cutoff)
    limit batch
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.tasks t using doomed d where t.id = d.id returning d.user_id, d.finished
  )
  insert into public.lifetime_tally as l (user_id, tasks_created, tasks_completed)
  select g.user_id, count(*), count(*) filter (where g.finished) from gone g group by g.user_id
  on conflict (user_id) do update set tasks_created = l.tasks_created + excluded.tasks_created,
    tasks_completed = l.tasks_completed + excluded.tasks_completed;

  -- Vault buckets: counted for the owner; their items go with them (below, counted for whoever added each).
  -- Deleted items first, including every item of a deleted bucket, each for the person who added it.
  with doomed as (
    select i.id, coalesce(i.added_by, i.user_id) as counted_for from public.vault_items i
    where i.deleted_at < deleted_cutoff
       or exists (select 1 from public.vault_buckets b where b.id = i.bucket_id and b.deleted_at < deleted_cutoff)
    limit batch
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.vault_items i using doomed d where i.id = d.id returning d.counted_for
  )
  insert into public.lifetime_tally as l (user_id, vault_items)
  select g.counted_for, count(*) from gone g where g.counted_for is not null group by g.counted_for
  on conflict (user_id) do update set vault_items = l.vault_items + excluded.vault_items;
  -- A bucket goes once its items have (shares and stars cascade).
  with doomed as (
    select b.id, b.user_id from public.vault_buckets b
    where b.deleted_at < deleted_cutoff and not exists (select 1 from public.vault_items i where i.bucket_id = b.id)
    limit batch
  ), gone as (
    delete from public.vault_buckets b using doomed d where b.id = d.id returning d.user_id
  )
  insert into public.lifetime_tally as l (user_id, vault_buckets)
  select g.user_id, count(*) from gone g group by g.user_id
  on conflict (user_id) do update set vault_buckets = l.vault_buckets + excluded.vault_buckets;

  -- Quests: each live completion counts as a quest finished, at the quest's energy level (logs cascade).
  with doomed as (
    select q.id, q.user_id, q.energy_level from public.quests q where q.deleted_at < deleted_cutoff limit batch
  ), done as (
    select d.user_id, count(ql.id) as n, array_agg(distinct d.energy_level) filter (where ql.id is not null and d.energy_level is not null) as energies
    from doomed d left join public.quest_logs ql on ql.quest_id = d.id and ql.deleted_at is null
    group by d.user_id
  ), by_month as (
    select m.user_id, jsonb_object_agg(m.month, m.n) as months from (
      select d.user_id, to_char(ql.date, 'YYYY-MM') as month, count(*) as n from doomed d
      join public.quest_logs ql on ql.quest_id = d.id and ql.deleted_at is null
      group by d.user_id, to_char(ql.date, 'YYYY-MM')) m
    group by m.user_id
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.quests q using doomed d where q.id = d.id returning d.user_id
  )
  insert into public.lifetime_tally as l (user_id, quests_finished, quest_energies, quest_months)
  select x.user_id, x.n, coalesce(x.energies, '{}'), coalesce(b.months, '{}')
  from done x left join by_month b on b.user_id = x.user_id where x.user_id in (select user_id from gone)
  on conflict (user_id) do update set quests_finished = l.quests_finished + excluded.quests_finished,
    quest_energies = array(select distinct e from unnest(l.quest_energies || excluded.quest_energies) e order by 1),
    quest_months = coalesce((select jsonb_object_agg(e.key, e.n) from (
      select key, sum(value::int) as n from (
        select * from jsonb_each_text(l.quest_months) union all select * from jsonb_each_text(excluded.quest_months)) a
      group by key) e), '{}');

  -- Habits: counted as created; their live check-ins (one a day) still count; their best streak is kept.
  -- A routine step that is this habit loses the link first, so a live routine's removed step and its history stay.
  update public.routine_steps s set habit_id = null
  where s.habit_id in (select h.id from public.habits h where h.deleted_at < deleted_cutoff);
  with doomed as (
    select h.id, h.user_id, h.best_streak from public.habits h where h.deleted_at < deleted_cutoff limit batch
  ), checkins as (
    select d.id, count(distinct hl.date) as n from doomed d
    join public.habit_logs hl on hl.habit_id = d.id and hl.deleted_at is null and hl.status = 'completed'
    group by d.id
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.habits h using doomed d where h.id = d.id returning d.id, d.user_id, d.best_streak
  )
  insert into public.lifetime_tally as l (user_id, habits_created, habit_checkins, best_habit_streak)
  select g.user_id, count(*), coalesce(sum(c.n), 0), max(g.best_streak)
  from gone g left join checkins c on c.id = g.id group by g.user_id
  on conflict (user_id) do update set habits_created = l.habits_created + excluded.habits_created,
    habit_checkins = l.habit_checkins + excluded.habit_checkins,
    best_habit_streak = greatest(l.best_habit_streak, excluded.best_habit_streak);

  -- Routines: their live finished runs still count; their best streak is kept (steps, runs, step logs cascade).
  with doomed as (
    select r.id, r.user_id, coalesce(r.best_streak, 0) as best from public.routines r
    where r.deleted_at < deleted_cutoff limit batch
  ), finished as (
    select d.id, count(*) as n from doomed d
    join public.routine_runs rr on rr.routine_id = d.id and rr.deleted_at is null and rr.finished_at is not null
    group by d.id
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.routines r using doomed d where r.id = d.id returning d.id, d.user_id, d.best
  )
  insert into public.lifetime_tally as l (user_id, routines_finished, best_routine_streak)
  select g.user_id, coalesce(sum(f.n), 0), max(g.best) from gone g left join finished f on f.id = g.id group by g.user_id
  on conflict (user_id) do update set routines_finished = l.routines_finished + excluded.routines_finished,
    best_routine_streak = greatest(l.best_routine_streak, excluded.best_routine_streak);

  -- Events (invites and their recipients cascade). The months they rule out for Adulting are kept: a cancelled event
  -- for its host, and a dropped-out invitation for the invitee.
  with doomed as (
    select e.id, e.user_id, e.cancelled_at, to_char(e.start_date, 'YYYY-MM') as month from public.events e
    where e.deleted_at < deleted_cutoff limit batch
  ), ruled_out as (
    select d.user_id, d.month from doomed d where d.cancelled_at is not null
    union
    select r.user_id, d.month from doomed d
    join public.event_invites i on i.event_id = d.id and i.deleted_at is null and i.response = 'dropped'
    join public.invite_recipients r on r.invite_id = i.id
  ), tags as (
    delete from public.item_tags it where it.item_id in (select id from doomed)
  ), gone as (
    delete from public.events e using doomed d where e.id = d.id returning e.id
  )
  insert into public.lifetime_tally as l (user_id, adulting_cancelled_months)
  select o.user_id, array_agg(distinct o.month) from ruled_out o where exists (select 1 from gone) group by o.user_id
  on conflict (user_id) do update set adulting_cancelled_months =
    array(select distinct m from unnest(l.adulting_cancelled_months || excluded.adulting_cancelled_months) m order by 1);

  -- Up to when everything is counted: moved on only for people with nothing older left (a batch may leave some), and
  -- never back. Devices drop their copies of rows from before these times.
  insert into public.lifetime_tally as l (user_id, deleted_before, finished_before)
  select p.user_id, deleted_cutoff, finished_cutoff from public.profiles p
  where not exists (select 1 from public.tasks t where t.user_id = p.user_id and (t.deleted_at < deleted_cutoff
      or (t.deleted_at is null and t.status = 'done' and t.completed_at < finished_cutoff)
      or (t.deleted_at is null and t.status = 'cancelled' and t.updated_at < finished_cutoff)))
    and not exists (select 1 from public.vault_items i where (i.user_id = p.user_id or i.added_by = p.user_id) and i.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.vault_buckets b where b.user_id = p.user_id and b.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.vault_items i join public.vault_buckets b on b.id = i.bucket_id
      where coalesce(i.added_by, i.user_id) = p.user_id and b.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.quests q where q.user_id = p.user_id and q.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.habits h where h.user_id = p.user_id and h.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.routines r where r.user_id = p.user_id and r.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.events e where e.user_id = p.user_id and e.deleted_at < deleted_cutoff)
    and not exists (select 1 from public.events e
      join public.event_invites i on i.event_id = e.id
      join public.invite_recipients r on r.invite_id = i.id
      where r.user_id = p.user_id and e.deleted_at < deleted_cutoff)
  on conflict (user_id) do update set
    deleted_before = greatest(l.deleted_before, excluded.deleted_before),
    finished_before = greatest(l.finished_before, excluded.finished_before)
  where l.deleted_before is distinct from greatest(l.deleted_before, excluded.deleted_before)
     or l.finished_before is distinct from greatest(l.finished_before, excluded.finished_before);

end;
$$;
revoke all on function public.tidy_trophy_rows(timestamptz, timestamptz, integer) from public, anon, authenticated;
