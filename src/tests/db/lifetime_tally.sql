-- Checks for the lifetime tally (SPEC §4 Keeping the database small, Trophies stay right). Always rolls back.
-- Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  old constant timestamptz := now() - interval '100 days';
  long_ago constant timestamptz := now() - interval '2 years';
  bucket uuid := gen_random_uuid();
  quest uuid := gen_random_uuid();
  habit uuid := gen_random_uuid();
  routine uuid := gen_random_uuid();
  kept_routine uuid := gen_random_uuid();
  kept_step uuid := gen_random_uuid();
  party uuid := gen_random_uuid();
  invite uuid := gen_random_uuid();
  t public.lifetime_tally;
  n int;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{}', 'authenticated', 'authenticated'),
    (carol, 'carol@test.invalid', '{}', 'authenticated', 'authenticated');

  set local session_replication_role = replica; -- keep the backdated times (set_updated_at sets them on insert)
  insert into public.tasks (user_id, title, status, completed_at, created_at, updated_at, deleted_at) values
    (alice, 'deleted', 'open', null, old, old, old),
    (alice, 'done long ago', 'done', long_ago, long_ago, long_ago, null),
    (alice, 'cancelled long ago', 'cancelled', null, long_ago, long_ago, null),
    (alice, 'open long ago', 'open', null, long_ago, long_ago, null),
    (alice, 'deleted lately', 'open', null, old, now(), now());
  -- A deleted bucket: counted for its owner; its items for whoever added each.
  insert into public.vault_buckets (id, user_id, name, deleted_at) values (bucket, alice, 'Films', old);
  insert into public.vault_items (user_id, bucket_id, title, added_by, deleted_at) values
    (alice, bucket, 'Mine', alice, old), (alice, bucket, 'Bob''s', bob, old);
  insert into public.quests (id, user_id, title, energy_level, deleted_at) values (quest, alice, 'Hike', 'fun', old);
  insert into public.quest_logs (user_id, quest_id, date, completed_at, deleted_at) values
    (alice, quest, current_date - 200, long_ago, null), (alice, quest, current_date - 199, long_ago, null),
    (alice, quest, current_date - 198, long_ago, old);
  insert into public.habits (id, user_id, title, best_streak, deleted_at) values (habit, alice, 'Walk', 5, old);
  insert into public.habit_logs (user_id, habit_id, date, status, completed_at, deleted_at) values
    (alice, habit, current_date - 200, 'completed', long_ago, null),
    (alice, habit, current_date - 199, 'completed', long_ago, null),
    (alice, habit, current_date - 198, 'missed', null, null),
    (alice, habit, current_date - 197, 'completed', long_ago, old);
  -- A routine I still have, whose step was that habit (removed from it): the step and its history stay.
  insert into public.routines (id, user_id, title) values (kept_routine, alice, 'Kept');
  insert into public.routine_steps (id, user_id, routine_id, title, habit_id, deleted_at) values
    (kept_step, alice, kept_routine, 'Walk', habit, old);
  insert into public.routines (id, user_id, title, best_streak, deleted_at) values (routine, alice, 'Gone', 4, old);
  insert into public.routine_runs (user_id, routine_id, date, started_at, finished_at, deleted_at) values
    (alice, routine, current_date - 200, long_ago, long_ago, null),
    (alice, routine, current_date - 199, long_ago, null, null),
    (alice, routine, current_date - 198, long_ago, long_ago, old);
  -- A cancelled event Bob had dropped out of: the month is ruled out for both.
  insert into public.events (id, user_id, title, start_date, end_date, cancelled_at, deleted_at) values
    (party, alice, 'Party', '2026-03-14', '2026-03-14', old, old);
  insert into public.event_invites (id, user_id, event_id, name, response) values (invite, alice, party, 'Bob', 'dropped');
  insert into public.invite_recipients (invite_id, user_id) values (invite, bob);
  insert into public.journal_entries (user_id, date, created_at) values (alice, current_date - 400, long_ago);
  -- Carol has two deleted tasks; a batch of one leaves one for the next night.
  insert into public.tasks (user_id, title, created_at, updated_at, deleted_at) values
    (carol, 'one', old, old, old), (carol, 'two', old, old, old);
  set local session_replication_role = origin;

  perform public.tidy_trophy_rows(batch => 1);
  select * into t from public.lifetime_tally where user_id = carol;
  if t.tasks_created <> 1 or t.deleted_before is not null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs wait while older rows are left (carol %, %)', t.tasks_created, t.deleted_before; end if;

  perform public.tidy_trophy_rows();
  perform public.tidy_trophy_rows(); -- again: nothing is counted twice

  select * into t from public.lifetime_tally where user_id = alice;
  if t.tasks_created <> 3 or t.tasks_completed <> 1 then
    raise exception 'FAIL: Spec §4 Trophies stay right: tasks fold once (created %, completed %)', t.tasks_created, t.tasks_completed; end if;
  if (select count(*) from public.tasks where user_id = alice) <> 2 then
    raise exception 'FAIL: Spec §4: deleted and long-finished tasks go; open and lately deleted ones stay'; end if;
  if t.vault_buckets <> 1 or t.vault_items <> 1 or (select vault_items from public.lifetime_tally where user_id = bob) <> 1 then
    raise exception 'FAIL: Spec §4 Trophies stay right: a bucket counts for its owner, each item for who added it'; end if;
  if t.quests_finished <> 2 or t.quest_energies <> '{fun}' then
    raise exception 'FAIL: Spec §4 Trophies stay right: a quest''s live completions fold with their energy (% %)', t.quests_finished, t.quest_energies; end if;
  if t.habits_created <> 1 or t.habit_checkins <> 2 or t.best_habit_streak <> 5 then
    raise exception 'FAIL: Spec §4 Deleted habits: counted as created, live check-ins and best streak kept (% % %)', t.habits_created, t.habit_checkins, t.best_habit_streak; end if;
  if t.routines_finished <> 1 or t.best_routine_streak <> 4 then
    raise exception 'FAIL: Spec §4 Deleted routines: live finished runs and best streak kept (% %)', t.routines_finished, t.best_routine_streak; end if;
  if not exists (select 1 from public.routine_steps where id = kept_step) then
    raise exception 'FAIL: Spec §4 Kept: a step removed from a routine I still have'; end if;
  if t.adulting_cancelled_months <> '{2026-03}' or (select adulting_cancelled_months from public.lifetime_tally where user_id = bob) <> '{2026-03}' then
    raise exception 'FAIL: Spec §4 Cancelled events go too: the month stays ruled out for Adulting'; end if;
  if exists (select 1 from public.events where id = party) or exists (select 1 from public.habits where id = habit)
    or exists (select 1 from public.routines where id = routine) or exists (select 1 from public.quests where id = quest)
    or exists (select 1 from public.vault_buckets where id = bucket) then
    raise exception 'FAIL: Spec §4 Deleted things go 90 days after they were deleted'; end if;
  if not exists (select 1 from public.journal_entries where user_id = alice) then
    raise exception 'FAIL: Spec §4 Never removed: journal entries'; end if;
  if t.deleted_before is null or t.finished_before is null
    or (select deleted_before from public.lifetime_tally where user_id = carol) is null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs move once nothing older is left'; end if;

  -- Carol's cutoff also waits for an item she added to Alice's deleted bucket (batch 0: nothing is removed tonight).
  update public.lifetime_tally set deleted_before = null where user_id = carol;
  insert into public.vault_buckets (id, user_id, name, deleted_at) values (party, alice, 'Shared', now() - interval '100 days');
  insert into public.vault_items (user_id, bucket_id, title, added_by) values (alice, party, 'Hers', carol);
  perform public.tidy_trophy_rows(batch => 0);
  if (select deleted_before from public.lifetime_tally where user_id = carol) is not null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs wait for my items in someone else''s deleted bucket'; end if;

  -- Only I can read my tally, and no one can write it.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lifetime_tally where user_id = alice;
  if n <> 0 then raise exception 'FAIL: Spec §4: another person can''t read my tally'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lifetime_tally;
  if n <> 1 then raise exception 'FAIL: Spec §4: I can read my tally'; end if;
  begin
    update public.lifetime_tally set tasks_created = 999 where user_id = alice;
    raise exception 'FAIL: Spec §4: my devices never write the tally';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  raise exception 'PASS: lifetime tally checks passed (test data rolled back)';
end
$$;
