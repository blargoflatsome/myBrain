-- Checks for the lifetime tally that the shared contract (tally_contract.sql) can't make: batches and cutoffs, folding
-- twice, what's never removed, and who can read or write the tally (SPEC §4 Keeping the database small). What each
-- removed row adds is the contract's job. Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  old constant timestamptz := now() - interval '100 days';
  long_ago constant timestamptz := now() - interval '2 years';
  habit uuid := gen_random_uuid();
  kept_routine uuid := gen_random_uuid();
  kept_step uuid := gen_random_uuid();
  shared uuid := gen_random_uuid();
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
  insert into public.tasks (user_id, title, status, created_at, updated_at, deleted_at) values
    (alice, 'deleted', 'open', old, old, old);
  -- A routine I still have, whose step was a habit I deleted long ago: the step and its history stay.
  insert into public.habits (id, user_id, title, deleted_at) values (habit, alice, 'Walk', old);
  insert into public.routines (id, user_id, title) values (kept_routine, alice, 'Kept');
  insert into public.routine_steps (id, user_id, routine_id, title, habit_id, deleted_at) values
    (kept_step, alice, kept_routine, 'Walk', habit, old);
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
  if t.tasks_created <> 1 then
    raise exception 'FAIL: Spec §4 Trophies stay right: a removed row counts exactly once (%)', t.tasks_created; end if;
  if not exists (select 1 from public.routine_steps where id = kept_step) then
    raise exception 'FAIL: Spec §4 Kept: a step removed from a routine I still have'; end if;
  if not exists (select 1 from public.journal_entries where user_id = alice) then
    raise exception 'FAIL: Spec §4 Never removed: journal entries'; end if;
  if t.deleted_before is null or t.finished_before is null
    or (select deleted_before from public.lifetime_tally where user_id = carol) is null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs move once nothing older is left'; end if;

  -- Carol's cutoff also waits for an item she added to Alice's deleted bucket (batch 0: nothing is removed tonight).
  update public.lifetime_tally set deleted_before = null where user_id = carol;
  insert into public.vault_buckets (id, user_id, name, deleted_at) values (shared, alice, 'Shared', old);
  insert into public.vault_items (user_id, bucket_id, title, added_by) values (alice, shared, 'Hers', carol);
  perform public.tidy_trophy_rows(batch => 0);
  if (select deleted_before from public.lifetime_tally where user_id = carol) is not null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs wait for my items in someone else''s deleted bucket'; end if;

  -- Carol's cutoff also waits for her invitation to Bob's deleted event the batch left (a dropped one rules out a month).
  delete from public.vault_buckets where id = shared;
  set local session_replication_role = replica;
  insert into public.events (id, user_id, title, start_date, end_date, deleted_at) values
    (party, bob, 'Party', current_date - 120, current_date - 120, old);
  insert into public.event_invites (id, user_id, event_id, response) values (invite, bob, party, 'dropped');
  insert into public.invite_recipients (invite_id, user_id) values (invite, carol);
  set local session_replication_role = origin;
  perform public.tidy_trophy_rows(batch => 0);
  if (select deleted_before from public.lifetime_tally where user_id = carol) is not null then
    raise exception 'FAIL: Spec §4 Devices match the server: the cutoffs wait for my invitation to someone else''s deleted event'; end if;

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
