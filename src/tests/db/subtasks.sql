-- Checks for sub-tasks and the Daily Quest pick (SPEC §4, §5 Tasks Sub-tasks, §5 Dashboard Daily Quest, §8).
-- Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  parent constant uuid := 'aaaaaaaa-1111-4111-8111-111111111111';
  step1  constant uuid := 'aaaaaaaa-1111-4111-8111-111111111112';
  bobs   constant uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  loose  constant uuid := 'aaaaaaaa-1111-4111-8111-111111111113';
  other  constant uuid := 'aaaaaaaa-1111-4111-8111-111111111114';
  r record;
  n int;
  i int;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{}', 'authenticated', 'authenticated');
  insert into public.tasks (id, user_id, title) values (bobs, bob, 'Bob''s task');
  insert into public.quests (user_id, title) values (alice, 'A quest');

  select count(*) into n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'daily_quests';
  if n <> 1 then raise exception 'FAIL: Spec §7: the Daily Quest pick syncs live through Realtime'; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);

  -- Additive: a task with no parent is a standalone task with Include in Quests off.
  insert into public.tasks (id, title) values (parent, 'Plan the trip'), (loose, 'Buy stamps'), (other, 'Another');
  select * into r from public.tasks where id = loose;
  if r.parent_id is not null or r.include_in_quests or r.completed_with_parent or r.sort_order <> 0 then
    raise exception 'FAIL: Spec §5 Sub-tasks: every existing task stays a standalone task with Include in Quests off';
  end if;

  insert into public.tasks (id, title, parent_id, sort_order) values (step1, 'Book flights', parent, 1);
  select count(*) into n from public.tasks where parent_id = parent;
  if n <> 1 then raise exception 'FAIL: Spec §5 Sub-tasks: a task can have sub-tasks'; end if;

  -- One level deep.
  begin
    insert into public.tasks (title, parent_id) values ('A step of a step', step1);
    raise exception 'FAIL: Spec §5 Sub-tasks: a sub-task can not have sub-tasks';
  exception when check_violation then null;
  end;
  begin
    update public.tasks set parent_id = other where id = parent;
    raise exception 'FAIL: Spec §5 Sub-tasks: a task that has sub-tasks can not become a sub-task';
  exception when check_violation then null;
  end;
  begin
    update public.tasks set parent_id = id where id = other;
    raise exception 'FAIL: Spec §5 Sub-tasks: a task can not be its own parent';
  exception when check_violation then null;
  end;

  -- Only a parent of mine.
  begin
    insert into public.tasks (title, parent_id) values ('Slipped under Bob''s task', bobs);
    raise exception 'FAIL: Spec §8: a sub-task can not be added to another user''s task';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.tasks set parent_id = bobs where id = loose;
    raise exception 'FAIL: Spec §8: a task can not be moved under another user''s task';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.tasks (title, parent_id) values ('Orphan', gen_random_uuid());
    raise exception 'FAIL: Spec §5 Sub-tasks: a sub-task needs a parent that exists';
  exception when foreign_key_violation then null;
  end;

  -- A deleted or cancelled parent takes no new open steps; a step that is already cancelled or deleted still may arrive.
  update public.tasks set status = 'cancelled' where id = other;
  begin
    insert into public.tasks (title, parent_id) values ('Late step', other);
    raise exception 'FAIL: Spec §5 Sub-tasks: a cancelled task can not take sub-tasks';
  exception when check_violation then null;
  end;
  insert into public.tasks (title, parent_id, status) values ('Cancelled with its parent', other, 'cancelled');
  update public.tasks set status = 'open', deleted_at = now() where id = other;
  begin
    insert into public.tasks (title, parent_id) values ('Late step', other);
    raise exception 'FAIL: Spec §5 Sub-tasks: a deleted task can not take sub-tasks';
  exception when check_violation then null;
  end;
  insert into public.tasks (title, parent_id, deleted_at) values ('Deleted with its parent', other, now());

  -- At most 20 sub-tasks; a deleted one makes room; bringing one back can not make a 21st.
  for i in 2..20 loop
    insert into public.tasks (title, parent_id, sort_order) values ('Step ' || i, parent, i);
  end loop;
  begin
    insert into public.tasks (title, parent_id) values ('Step 21', parent);
    raise exception 'FAIL: Spec §5 Sub-tasks: at most 20 sub-tasks per Parent Task';
  exception when sqlstate 'P0429' then null;
  end;
  begin
    update public.tasks set parent_id = parent where id = loose;
    raise exception 'FAIL: Spec §5 Sub-tasks: moving a task under a full Parent Task is refused too';
  exception when sqlstate 'P0429' then null;
  end;
  update public.tasks set deleted_at = now() where id = step1;
  insert into public.tasks (title, parent_id) values ('Step 21 takes the deleted one''s place', parent);
  begin
    update public.tasks set deleted_at = null where id = step1;
    raise exception 'FAIL: Spec §5 Sub-tasks: bringing a deleted step back can not make a 21st';
  exception when sqlstate 'P0429' then null;
  end;
  -- Done steps still count toward the 20 (they stay in the list).
  update public.tasks set status = 'done', completed_at = now() where parent_id = parent and title = 'Step 2';
  begin
    insert into public.tasks (title, parent_id) values ('Step 22', parent);
    raise exception 'FAIL: Spec §5 Sub-tasks: completed steps count toward the 20';
  exception when sqlstate 'P0429' then null;
  end;

  -- Editing a step in other ways is never refused for its parent's state.
  update public.tasks set status = 'cancelled' where id = parent;
  update public.tasks set title = 'Renamed', include_in_quests = true, completed_with_parent = true where parent_id = parent and title = 'Step 3';
  select count(*) into n from public.tasks where parent_id = parent and include_in_quests and completed_with_parent;
  if n <> 1 then raise exception 'FAIL: Spec §5 Sub-tasks: a step keeps Include in Quests and completed_with_parent'; end if;

  -- The Daily Quest pick: mine only, one a day, a quest, task or sub-task.
  insert into public.daily_quests (date, kind, item_id) values ('2026-12-09', 'sub_task', step1);
  begin
    insert into public.daily_quests (date, kind, item_id) values ('2026-12-09', 'task', loose);
    raise exception 'FAIL: Spec §5 Daily Quest: one pick per person per day';
  exception when unique_violation then null;
  end;
  begin
    insert into public.daily_quests (date, kind, item_id) values ('2026-12-10', 'event', loose);
    raise exception 'FAIL: Spec §4: a daily pick is a quest, a task or a sub-task';
  exception when check_violation then null;
  end;
  begin
    insert into public.daily_quests (user_id, date, kind, item_id) values (bob, '2026-12-10', 'task', bobs);
    raise exception 'FAIL: Spec §8: a user can not set another user''s daily pick';
  exception when insufficient_privilege then null;
  end;
  delete from public.daily_quests;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: Spec §7: clients can not hard-delete a daily pick (soft delete only)'; end if;
  -- A re-pick changes the row in place.
  update public.daily_quests set kind = 'task', item_id = loose where date = '2026-12-09';
  insert into public.daily_quests (date, kind, item_id) values ('2026-12-10', 'quest', (select id from public.quests limit 1));

  execute 'reset role';
  insert into public.daily_quests (user_id, date, kind, item_id) values (bob, '2026-12-09', 'task', bobs);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  select count(*) into n from public.daily_quests where user_id <> alice;
  if n <> 0 then raise exception 'FAIL: Spec §8: a user can read only their own daily picks'; end if;

  -- Delete my data: Tasks removes the task and sub-task picks and every step with its parent; Quests the quest pick.
  perform public.delete_my_data(array['tasks']);
  execute 'reset role';
  select count(*) into n from public.tasks where user_id = alice;
  if n <> 0 then raise exception 'FAIL: Spec §8: Delete my data removes my tasks together with their sub-tasks'; end if;
  select count(*) into n from public.daily_quests where user_id = alice and kind in ('task', 'sub_task');
  if n <> 0 then raise exception 'FAIL: Spec §8: Delete my data removes the daily pick when it was a task'; end if;
  select count(*) into n from public.daily_quests where user_id = alice and kind = 'quest';
  if n <> 1 then raise exception 'FAIL: Spec §8: deleting my tasks leaves a daily pick that is a quest'; end if;
  select count(*) into n from public.tasks where user_id = bob;
  if n <> 1 then raise exception 'FAIL: Spec §8: Delete my data never touches other people''s tasks'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.delete_my_data(array['quests']);
  execute 'reset role';
  select count(*) into n from public.daily_quests where user_id = alice;
  if n <> 0 then raise exception 'FAIL: Spec §8: Delete my data removes the daily pick when it was a quest'; end if;
  select count(*) into n from public.daily_quests where user_id = bob;
  if n <> 1 then raise exception 'FAIL: Spec §8: Delete my data never touches other people''s daily picks'; end if;

  -- The nightly tidy removes a parent on its own: its steps stay as tasks of their own (and are tallied when their turn comes).
  insert into public.tasks (id, user_id, title) values (parent, alice, 'Old parent');
  insert into public.tasks (user_id, title, parent_id, status, completed_at)
    values (alice, 'Kept step', parent, 'done', now());
  delete from public.tasks where id = parent;
  select count(*) into n from public.tasks where user_id = alice and title = 'Kept step' and parent_id is null;
  if n <> 1 then raise exception 'FAIL: Spec §4: removing a parent row never removes a step the tally has not counted'; end if;

  raise exception 'PASS: all sub-task rule checks passed (test data rolled back)';
end
$$;
