-- Checks for the reminder job (SPEC §5 High-priority tasks and priority habits, §6 Notifications). Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  meds uuid;
  stretch uuid;
  morning uuid;
  insulin uuid;
  once uuid;
  undated uuid;
  low uuid;
  soon uuid;
  txt text;
  n int;
  -- Tue Nov 10 2026 in New York (UTC-5).
  t0759 constant timestamptz := '2026-11-10 07:59:00-05';
  t0801 constant timestamptz := '2026-11-10 08:01:00-05';
  t2301 constant timestamptz := '2026-11-10 23:01:00-05';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated');
  update public.profiles set timezone = 'America/New_York' where user_id = alice;

  insert into public.habits (user_id, title, notify_time, start_date, is_priority) values (alice, 'Meds', '08:00', '2026-11-01', true) returning id into meds;
  insert into public.habits (user_id, title, notify_time, start_date) values (alice, 'Stretch', '08:00', '2026-11-01') returning id into stretch;
  insert into public.routines (user_id, title, notify_time, start_date) values (alice, 'Morning', '08:00', '2026-11-01') returning id into morning;
  -- High tasks (SPEC §5, 2026-11-18): Insulin carried over from yesterday, Once is for Thursday, Undated has no reminder.
  insert into public.tasks (user_id, title, priority, reminder_time, due_date) values (alice, 'Insulin', 3, '08:00', '2026-11-09') returning id into insulin;
  insert into public.tasks (user_id, title, priority, reminder_time, due_date) values (alice, 'Once', 3, '08:00', '2026-11-12') returning id into once;
  insert into public.tasks (user_id, title, priority) values (alice, 'Undated', 3) returning id into undated;
  begin
    insert into public.tasks (user_id, title, priority, reminder_time, due_date) values (alice, 'Low', 1, '08:00', '2026-11-10') returning id into low;
    raise exception 'FAIL: Spec §5: only High tasks can have a reminder';
  exception when check_violation then null;
  end;
  begin
    insert into public.tasks (user_id, title, priority, reminder_time) values (alice, 'No date', 3, '08:00');
    raise exception 'FAIL: Spec §5: a task reminder needs a date';
  exception when check_violation then null;
  end;

  -- Due at the reminder time, in the user's own timezone.
  select count(*) into n from public.due_reminders(t0759) where user_id = alice;
  if n <> 0 then raise exception 'FAIL: Spec §6: nothing is due before its local reminder time'; end if;
  select count(*) into n from public.due_reminders(t0801) where user_id = alice;
  if n <> 4 then raise exception 'FAIL: Spec §6: habits, routine and the carried-over High task are due at 8:01 local (got %)', n; end if;
  select count(*) into n from public.due_reminders(t0801) where item_id = once;
  if n <> 0 then raise exception 'FAIL: Spec §5: a High task''s reminder waits for its date'; end if;
  select count(*) into n from public.due_reminders(t0801) where item_id = insulin and kind = 'task' and is_priority and url = '/tasks';
  if n <> 1 then raise exception 'FAIL: Spec §5: a High task''s reminder is a priority reminder that opens Tasks'; end if;
  select count(*) into n from public.due_reminders(t0801) where item_id = meds and is_priority;
  if n <> 1 then raise exception 'FAIL: Spec §5: a priority habit is sent as a priority reminder'; end if;
  select count(*) into n from public.due_reminders(t0801) where item_id = morning and url = '/routines/' || morning || '/run';
  if n <> 1 then raise exception 'FAIL: Spec §5 Routines: a routine reminder opens the routine in progress'; end if;

  -- Completed items are not sent.
  insert into public.habit_logs (user_id, habit_id, date, status, completed_at) values (alice, stretch, '2026-11-10', 'completed', t0759);
  select count(*) into n from public.due_reminders(t0801) where item_id = stretch;
  if n <> 0 then raise exception 'FAIL: Spec §6: a completed habit is not reminded'; end if;
  update public.tasks set status = 'done' where id = insulin;
  select count(*) into n from public.due_reminders(t0801) where item_id = insulin;
  if n <> 0 then raise exception 'FAIL: Spec §5: a crossed-off High task is not reminded'; end if;
  update public.tasks set status = 'open' where id = insulin;

  -- Sent once a day; again only after a snooze runs out.
  insert into public.reminder_state (user_id, kind, item_id, date, last_sent_at) values (alice, 'habit', meds, '2026-11-10', t0801);
  select count(*) into n from public.due_reminders(t0801 + interval '5 minutes') where item_id = meds;
  if n <> 0 then raise exception 'FAIL: Spec §6: a reminder is not re-sent on its own'; end if;
  update public.reminder_state set snoozed_until = t0801 + interval '10 minutes' where item_id = meds;
  select count(*) into n from public.due_reminders(t0801 + interval '9 minutes') where item_id = meds;
  if n <> 0 then raise exception 'FAIL: Spec §5: a snoozed reminder waits for the snooze to end'; end if;
  select count(*) into n from public.due_reminders(t0801 + interval '11 minutes') where item_id = meds;
  if n <> 1 then raise exception 'FAIL: Spec §5: a snoozed reminder comes back after 10 minutes'; end if;

  -- Cancel stops it for the day.
  insert into public.reminder_state (user_id, kind, item_id, date, cancelled_at) values (alice, 'task', insulin, '2026-11-10', t0801);
  select count(*) into n from public.due_reminders(t0801 + interval '1 hour') where item_id = insulin;
  if n <> 0 then raise exception 'FAIL: Spec §5: a cancelled priority reminder is not sent again today'; end if;

  -- Due-by deadlines (SPEC §5 Tasks, Due by): Thursday's deadline, seen from each day at 9:01 am New York time.
  insert into public.tasks (user_id, title, due_by, due_by_set_at) values (alice, 'Taxes', '2026-11-12', '2026-11-01 12:00:00-05') returning id into soon;
  select string_agg(coalesce((select r.detail || case when r.is_priority then '!' else '' end from public.due_reminders(d.at) r where r.item_id = soon), '-'), ', ' order by d.at) into txt
  from generate_series('2026-11-08 09:01:00-05'::timestamptz, '2026-11-14 09:01:00-05'::timestamptz, interval '1 day') as d(at);
  if txt <> '-, in 3, -, -, due!, overdue, overdue' then raise exception 'FAIL: Spec §5 Due by: a bell 3 days before, a priority reminder on the day, a bell each day overdue (got %)', txt; end if;
  select count(*) into n from public.due_reminders('2026-11-12 08:59:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: deadline alerts wait for 9:00 am'; end if;
  insert into public.reminder_state (user_id, kind, item_id, date, last_sent_at) values (alice, 'task', soon, '2026-11-13', '2026-11-13 09:01:00-05');
  select count(*) into n from public.due_reminders('2026-11-13 18:00:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: an overdue task has one alert a day at most'; end if;
  update public.tasks set due_by_warn_days = 0 where id = soon;
  select count(*) into n from public.due_reminders('2026-11-09 09:01:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: no early bell when I chose none'; end if;
  update public.tasks set due_by_set_at = '2026-11-12 10:00:00-05' where id = soon;
  select count(*) into n from public.due_reminders('2026-11-12 11:00:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: setting a deadline never sets its alert off at once'; end if;
  update public.tasks set due_by_set_at = null, priority = 3, due_date = '2026-11-12', reminder_time = '18:00' where id = soon;
  select count(*) into n from public.due_reminders('2026-11-12 11:00:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: the task''s own reminder that day rings instead'; end if;
  -- A deadline alert sent or cancelled that morning doesn't stop a reminder I then set for later; once it has rung, it's done.
  insert into public.reminder_state (user_id, kind, item_id, date, last_sent_at, cancelled_at) values (alice, 'task', soon, '2026-11-12', '2026-11-12 09:01:00-05', '2026-11-12 09:02:00-05');
  select count(*) into n from public.due_reminders('2026-11-12 18:01:00-05') where item_id = soon;
  if n <> 1 then raise exception 'FAIL: Spec §5 Due by: a later reminder of its own still rings after the deadline alert'; end if;
  update public.reminder_state set last_sent_at = '2026-11-12 18:01:00-05' where item_id = soon and date = '2026-11-12';
  select count(*) into n from public.due_reminders('2026-11-12 18:05:00-05') where item_id = soon;
  if n <> 0 then raise exception 'FAIL: Spec §5 Due by: its own reminder rings once that day'; end if;
  -- Blocked (SPEC §5 Tasks, Blocked): its own reminder and the evening one skip it; its deadline rings as an ordinary bell.
  update public.tasks set blocked_at = '2026-11-01 12:00:00-05', reminder_time = '08:00' where id = soon;
  delete from public.reminder_state where item_id = soon;
  select string_agg(coalesce((select r.detail || case when r.is_priority then '!' else '' end from public.due_reminders(d.at) r where r.item_id = soon), '-'), ', ' order by d.at) into txt
  from (values ('2026-11-12 08:01:00-05'::timestamptz), ('2026-11-12 09:01:00-05'), ('2026-11-13 09:01:00-05')) as d(at);
  if txt <> '-, blocked due, blocked overdue' then raise exception 'FAIL: Spec §5 Blocked: only ordinary deadline bells ring, saying it is blocked (got %)', txt; end if;
  insert into public.tasks (user_id, title, parent_id, due_date, priority, reminder_time) values (alice, 'Blocked step', soon, '2026-11-12', 3, '08:00');
  select count(*) into n from public.due_reminders('2026-11-12 08:01:00-05') where title = 'Blocked step';
  if n <> 0 then raise exception 'FAIL: Spec §5 Blocked: a blocked Parent Task pauses its steps'; end if;
  update public.profiles set evening_reminder_time = '21:00' where user_id = alice;
  select detail into txt from public.due_reminders('2026-11-12 21:01:00-05') where kind = 'evening';
  if txt like '%Taxes%' or txt like '%Blocked step%' then raise exception 'FAIL: Spec §5 Blocked: the evening reminder skips paused tasks'; end if;
  delete from public.tasks where parent_id = soon;
  delete from public.tasks where id = soon;

  -- Quiet hours hold ordinary reminders, but priority ones still ring (unless chosen otherwise).
  update public.profiles set quiet_hours_start = '22:00', quiet_hours_end = '07:00' where user_id = alice;
  delete from public.reminder_state where item_id = meds;
  select count(*) into n from public.due_reminders(t2301) where item_id = morning;
  if n <> 0 then raise exception 'FAIL: Spec §6: quiet hours hold ordinary reminders'; end if;
  select count(*) into n from public.due_reminders(t2301) where item_id = meds;
  if n <> 1 then raise exception 'FAIL: Spec §5: priority reminders ring during quiet hours by default'; end if;
  update public.profiles set quiet_hours_silence_priority = true where user_id = alice;
  select count(*) into n from public.due_reminders(t2301) where item_id = meds;
  if n <> 0 then raise exception 'FAIL: Spec §5: priority reminders can be silenced in quiet hours if I choose'; end if;

  -- The job records what it sent and when (so it does not repeat).
  update public.profiles set quiet_hours_start = null, quiet_hours_end = null, quiet_hours_silence_priority = false where user_id = alice;
  perform public.send_due_reminders(t0801 + interval '2 hours');
  select count(*) into n from public.reminder_state where item_id = meds and last_sent_at = t0801 + interval '2 hours';
  if n <> 1 then raise exception 'FAIL: Spec §6: sending a reminder records when it was sent'; end if;

  -- Other users cannot run the job or read anyone's subscriptions.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  begin
    perform public.due_reminders(now());
    raise exception 'FAIL: Spec §8: signed-in users cannot run the reminder job';
  exception when insufficient_privilege then null;
  end;

  raise exception 'PASS: all reminder checks passed (test data rolled back)';
end
$$;
