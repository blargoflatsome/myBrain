-- Checks for the nightly tidy (SPEC §4 Keeping the database small). Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  old constant timestamptz := now() - interval '100 days';
  recent constant timestamptz := now() - interval '10 days';
  habit uuid := gen_random_uuid();
  routine uuid := gen_random_uuid();
  step uuid := gen_random_uuid();
  run_gone uuid := gen_random_uuid();
  run_waits uuid := gen_random_uuid();
  n int;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated');

  -- Seeded with triggers off, so the backdated created_at values stay (set_updated_at sets it on insert).
  set local session_replication_role = replica;
  -- Server logs: one past its keep time and one within it, per log.
  insert into public.notification_log (user_id, kind, item_id, channel, sent_at) values
    (alice, 'old', gen_random_uuid(), 'webpush', now() - interval '31 days'),
    (alice, 'recent', gen_random_uuid(), 'webpush', now() - interval '29 days');
  insert into public.reminder_state (user_id, kind, item_id, date) values
    (alice, 'habit', gen_random_uuid(), current_date - 15), (alice, 'habit', gen_random_uuid(), current_date - 13);
  insert into public.outbound_messages (user_id, channel, kind, body, created_at) values
    (alice, 'push', 'message', 'old', now() - interval '91 days'), (alice, 'push', 'message', 'recent', recent);
  insert into public.assistant_calls (user_id, client_id, created_at) values
    (alice, 'old', now() - interval '31 days'), (alice, 'recent', recent);
  insert into public.assistant_actions (user_id, client_id, tool, summary, created_at) values
    (alice, 'old', 't', 'old', now() - interval '91 days'), (alice, 'recent', 't', 'recent', recent);
  insert into public.connect_code_tries (user_id, created_at) values
    (alice, now() - interval '25 hours'), (alice, now() - interval '23 hours');
  insert into public.tv_pair_tries (user_id, created_at) values
    (alice, now() - interval '25 hours'), (alice, now() - interval '23 hours');
  insert into public.daily_quests (user_id, date, kind, item_id) values
    (alice, current_date - 8, 'quest', gen_random_uuid()), (alice, current_date - 7, 'quest', gen_random_uuid());

  -- Deleted long ago, deleted recently, and old but live.
  insert into public.inbox (user_id, body, created_at, deleted_at) values
    (alice, 'old', old, old), (alice, 'recent', old, recent), (alice, 'live', old, null);
  insert into public.post_its (user_id, body, created_at, deleted_at) values
    (alice, 'old', old, old), (alice, 'recent', old, recent), (alice, 'live', old, null);
  insert into public.habits (id, user_id, title) values (habit, alice, 'Walk');
  insert into public.habit_logs (user_id, habit_id, date, status, completed_at, deleted_at) values
    (alice, habit, current_date - 100, 'completed', old, old),
    (alice, habit, current_date - 99, 'completed', old, recent),
    (alice, habit, current_date - 98, 'completed', old, null);
  -- A deleted run goes with its deleted step logs; one that still has a live step log waits.
  insert into public.routines (id, user_id, title) values (routine, alice, 'Morning');
  insert into public.routine_steps (id, user_id, routine_id, title) values (step, alice, routine, 'Stretch');
  insert into public.routine_runs (id, user_id, routine_id, date, started_at, deleted_at) values
    (run_gone, alice, routine, current_date - 100, old, old), (run_waits, alice, routine, current_date - 100, old, old);
  insert into public.routine_step_logs (user_id, run_id, step_id, status, logged_at, deleted_at) values
    (alice, run_gone, step, 'completed', old, old), (alice, run_waits, step, 'completed', old, null);
  insert into public.journal_entries (user_id, date, created_at) values (alice, current_date - 400, old);
  set local session_replication_role = origin;

  perform public.tidy_logs();
  perform public.tidy_deleted();

  select count(*) into n from public.notification_log where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Server logs: notification_log keeps 30 days (% left)', n; end if;
  select count(*) into n from public.reminder_state where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Server logs: reminder_state keeps 14 days (% left)', n; end if;
  select count(*) into n from public.outbound_messages where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Server logs: outbound_messages keeps 90 days (% left)', n; end if;
  select count(*) into n from public.assistant_calls where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Server logs: assistant_calls keeps 30 days (% left)', n; end if;
  select count(*) into n from public.assistant_actions where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Server logs: assistant_actions keeps 90 days (% left)', n; end if;
  select (select count(*) from public.connect_code_tries where user_id = alice)
       + (select count(*) from public.tv_pair_tries where user_id = alice) into n;
  if n <> 2 then raise exception 'FAIL: Spec §4 Server logs: wrong-code counts keep 1 day (% left)', n; end if;
  select count(*) into n from public.daily_quests where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §5 Daily Quest: picks are kept 7 days (% left)', n; end if;

  select count(*) into n from public.inbox where user_id = alice and body <> 'old';
  if n <> 2 or exists (select 1 from public.inbox where user_id = alice and body = 'old') then
    raise exception 'FAIL: Spec §4 Deleted things go 90 days after: Orphans'; end if;
  select count(*) into n from public.post_its where user_id = alice and body <> 'old';
  if n <> 2 or exists (select 1 from public.post_its where user_id = alice and body = 'old') then
    raise exception 'FAIL: Spec §4 Deleted things go 90 days after: Post Its'; end if;
  select count(*) into n from public.habit_logs where user_id = alice;
  if n <> 2 or exists (select 1 from public.habit_logs where user_id = alice and deleted_at = old) then
    raise exception 'FAIL: Spec §4 Deleted things go 90 days after: unchecked habit days, never a live one'; end if;
  if exists (select 1 from public.routine_runs where id = run_gone)
    or not exists (select 1 from public.routine_runs where id = run_waits)
    or not exists (select 1 from public.routine_step_logs where run_id = run_waits) then
    raise exception 'FAIL: Spec §4 Deleted things go 90 days after: deleted runs, never a live step log'; end if;
  if not exists (select 1 from public.journal_entries where user_id = alice) then
    raise exception 'FAIL: Spec §4 Never removed: journal entries'; end if;

  -- Size warning: over the limit, the owner gets one alert, and not again within the week.
  perform public.warn_db_size(1);
  if exists (select 1 from public.notifications where user_id = alice and kind = 'db_size') then
    raise exception 'FAIL: Spec §4 Size warning: no alert without an owner set'; end if;
  insert into public.app_owner (user_id) values (alice);
  perform public.warn_db_size(1);
  perform public.warn_db_size(1);
  select count(*) into n from public.notifications where user_id = alice and kind = 'db_size';
  if n <> 1 then raise exception 'FAIL: Spec §4 Size warning: one alert a week (% sent)', n; end if;
  perform public.send_connection_pushes();
  if exists (select 1 from public.notifications where user_id = alice and kind = 'db_size' and pushed_at is null) then
    raise exception 'FAIL: Spec §4 Size warning: the alert is pushed'; end if;

  -- The nightly tidy runs every part: the trophy fold, logs, deleted rows, the size warning and inactive accounts.
  delete from public.notifications where user_id = alice and kind = 'db_size';
  update public.profiles set last_active_at = now() - interval '19 months' where user_id = alice;
  set local session_replication_role = replica;
  insert into public.tasks (user_id, title, deleted_at) values (alice, 'old', old);
  insert into public.notification_log (user_id, kind, item_id, channel, sent_at) values
    (alice, 'old', gen_random_uuid(), 'webpush', now() - interval '31 days');
  insert into public.inbox (user_id, body, created_at, deleted_at) values (alice, 'old', old, old);
  set local session_replication_role = origin;
  perform public.tidy_up(1);
  if (select coalesce(sum(tasks_created), 0) from public.lifetime_tally where user_id = alice) <> 1
    or exists (select 1 from public.notification_log where user_id = alice and sent_at < now() - interval '30 days')
    or exists (select 1 from public.inbox where user_id = alice and deleted_at < now() - interval '90 days')
    or not exists (select 1 from public.notifications where user_id = alice and kind = 'db_size')
    or not exists (select 1 from public.notifications where user_id = alice and kind = 'inactive_warning') then
    raise exception 'FAIL: Spec §4 The nightly tidy runs every part'; end if;

  if has_function_privilege('authenticated', 'public.tidy_up(bigint, integer)', 'execute') then
    raise exception 'FAIL: Spec §8: only the scheduled job runs the tidy'; end if;
  if has_function_privilege('authenticated', 'public.tidy_inactive_accounts(integer)', 'execute')
    or has_function_privilege('authenticated', 'public.warn_db_size(bigint)', 'execute') then
    raise exception 'FAIL: Spec §8: only the scheduled job runs the tidy''s parts'; end if;

  raise exception 'PASS: nightly tidy checks passed (test data rolled back)';
end
$$;
