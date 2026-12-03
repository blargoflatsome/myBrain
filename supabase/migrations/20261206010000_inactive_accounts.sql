-- Inactive accounts, and switching on the folding of trophy rows (SPEC §4 Keeping the database small).

-- When I last used My Brain (any device, the TV or the assistant connector), written at most hourly. Existing accounts
-- start counting today.
alter table public.profiles
  add column last_active_at timestamptz not null default now(),
  add column inactive_warned_at timestamptz;

-- People can't set these themselves: from a device (role authenticated or anon) an insert takes the defaults and an
-- update keeps the old values. Server functions run as their owner, so they can.
create or replace function public.keep_profile_activity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.last_active_at := now();
      new.inactive_warned_at := null;
    else
      new.last_active_at := old.last_active_at;
      new.inactive_warned_at := old.inactive_warned_at;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.keep_profile_activity() from public, anon, authenticated;
create trigger profiles_keep_activity
before insert or update on public.profiles
for each row execute function public.keep_profile_activity();

-- Notes a use of the account: at most one write an hour, and a warned account is kept (its alert goes).
create function public.mark_active(uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set last_active_at = now(), inactive_warned_at = null
  where p.user_id = uid and (p.last_active_at < now() - interval '1 hour' or p.inactive_warned_at is not null);
  if found then
    update public.notifications n set deleted_at = now()
    where n.user_id = uid and n.kind = 'inactive_warning' and n.deleted_at is null;
  end if;
end;
$$;
revoke all on function public.mark_active(uuid) from public, anon, authenticated;

create function public.note_active()
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  perform public.mark_active(me);
end;
$$;
revoke all on function public.note_active() from public, anon;
grant execute on function public.note_active() to authenticated;

-- Delete My Account, shared with the nightly tidy's removal of inactive accounts. Behaviour unchanged.
create function public.delete_account_of(uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.event_invites i set deleted_at = now(), response = 'dropped'
  from public.invite_recipients r where r.invite_id = i.id and r.user_id = uid and i.deleted_at is null;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.delete_account_of(uuid) from public, anon, authenticated;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  perform public.delete_account_of(me);
end;
$$;

-- The inactive-account alert stays until the account is used or deleted.
create or replace function public.expire_notifications()
returns void language sql security definer set search_path = '' as $$
  update public.notifications n set deleted_at = now()
  where n.deleted_at is null and n.sent_at < now() - interval '7 days' and n.kind <> 'inactive_warning';
  delete from public.notifications where deleted_at < now() - interval '7 days';
$$;
revoke all on function public.expire_notifications() from public, anon, authenticated;

create or replace function public.tidy_up(size_limit bigint default 400 * 1024 * 1024, batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  deleted_cutoff constant timestamptz := now() - interval '90 days';
  t text;
  k integer;
  removed integer := 0;
  owner uuid;
  db_bytes bigint;
  quiet uuid;
begin
  -- Rows trophies count go into the lifetime tally in the same statement that removes them.
  perform public.tidy_trophy_rows(batch => batch);

  -- Server logs: kept only as long as they do their job (SPEC §4 Server logs keep only what they need).
  delete from public.notification_log where id in
    (select id from public.notification_log where sent_at < now() - interval '30 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.reminder_state where id in
    (select id from public.reminder_state where date < current_date - 14 limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.outbound_messages where id in
    (select id from public.outbound_messages where created_at < now() - interval '90 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.assistant_calls where id in
    (select id from public.assistant_calls where created_at < now() - interval '30 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.assistant_actions where id in
    (select id from public.assistant_actions where created_at < now() - interval '90 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.connect_code_tries where id in
    (select id from public.connect_code_tries where created_at < now() - interval '1 day' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.tv_pair_tries where id in
    (select id from public.tv_pair_tries where created_at < now() - interval '1 day' limit batch);
  get diagnostics k = row_count; removed := removed + k;

  -- Deleted over 90 days ago, in tables no trophy counts, and deleted child rows whose readers already skip them
  -- (never a live log). Step logs go before runs; a deleted run that still has a live step log waits.
  foreach t in array array['inbox', 'post_its', 'item_tags', 'tags', 'people', 'habit_pauses', 'vault_shares',
    'vault_stars', 'paired_devices', 'availability_exceptions', 'availability_rules', 'assistant_grants',
    'habit_logs', 'quest_logs', 'routine_step_logs'] loop
    execute format('delete from public.%I where id in (select id from public.%I where deleted_at < $1 limit $2)', t, t)
      using deleted_cutoff, batch;
    get diagnostics k = row_count; removed := removed + k;
  end loop;
  delete from public.routine_runs where id in (
    select r.id from public.routine_runs r
    where r.deleted_at < deleted_cutoff
      and not exists (select 1 from public.routine_step_logs l where l.run_id = r.id and l.deleted_at is null)
    limit batch);
  get diagnostics k = row_count; removed := removed + k;

  -- Size warning: above the limit, the owner of this copy gets an alert (pushed by send_connection_pushes), at most
  -- once a week (a cleared alert still counts).
  db_bytes := pg_database_size(current_database());
  select o.user_id into owner from public.app_owner o where o.deleted_at is null order by o.created_at limit 1;
  if db_bytes > size_limit and owner is not null and not exists (
    select 1 from public.notifications x
    where x.user_id = owner and x.kind = 'db_size' and x.sent_at > now() - interval '7 days'
  ) then
    perform public.record_notification(owner, 'db_size', null, 'Database almost full',
      format('The database is at %s MB of 500 MB.', round(db_bytes / (1024.0 * 1024.0))), '/', now());
  end if;

  -- Inactive accounts: unused for 18 months gets one alert (pushed by send_connection_pushes)...
  for quiet in
    select p.user_id from public.profiles p
    where p.last_active_at < now() - interval '18 months' and p.inactive_warned_at is null
    limit batch
  loop
    perform public.record_notification(quiet, 'inactive_warning', null, 'Still using My Brain?',
      'Past you hasn''t been here in 18 months. Open My Brain in the next 30 days to keep your account, or it will be deleted.',
      '/', now());
    update public.profiles set inactive_warned_at = now() where user_id = quiet;
  end loop;
  -- ...and still unused 30 days after it, the account is deleted like Delete My Account (50 a night at most).
  for quiet in
    select p.user_id from public.profiles p
    where p.inactive_warned_at < now() - interval '30 days' and p.last_active_at < p.inactive_warned_at
    limit 50
  loop
    perform public.delete_account_of(quiet);
  end loop;

  return removed;
end;
$$;
revoke all on function public.tidy_up(bigint, integer) from public, anon, authenticated;

-- The inactive-account alert is pushed like the size warning.
create or replace function public.send_connection_pushes(at timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n record;
  p public.profiles;
  subs jsonb;
  fn_url text;
  fn_secret text;
  req bigint;
  sent integer := 0;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'push_secret';
  for n in
    select * from public.notifications x
    where x.pushed_at is null and x.deleted_at is null
      and x.kind in ('connection_request', 'connection_accepted', 'cheer_reactions', 'cheer_unstuck', 'db_size',
        'inactive_warning')
    order by x.created_at limit 200
  loop
    select * into p from public.profiles where user_id = n.user_id;
    if n.read_at is not null or n.created_at < at - interval '1 day' or p.user_id is null then
      update public.notifications set pushed_at = at where id = n.id;
      continue;
    end if;
    if public.in_quiet_hours(p, at) then continue; end if;
    if p.notify_web_push and fn_url is not null and fn_secret is not null then
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into subs
      from public.push_subscriptions s where s.user_id = n.user_id and s.deleted_at is null;
      if subs is not null then
        select net.http_post(
          url := fn_url,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
          body := jsonb_build_object('subscriptions', subs, 'payload', jsonb_build_object(
            'title', n.title, 'body', n.body, 'url', n.url, 'tag', n.kind || ':' || coalesce(n.item_id::text, n.id::text),
            'priority', false))
        ) into req;
      end if;
    end if;
    update public.notifications set pushed_at = at where id = n.id;
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke all on function public.send_connection_pushes(timestamptz) from public, anon, authenticated;

-- The TV counts as using the account.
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
        'source', t.source, 'created_at', t.created_at, 'deleted_at', null))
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
        'week_interval', r.week_interval, 'deleted_at', null))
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
