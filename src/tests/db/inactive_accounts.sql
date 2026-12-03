-- Checks for inactive accounts and the nightly folding of trophy rows (SPEC §4 Keeping the database small). Always
-- rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  n int;
  t timestamptz;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob, 'bob@test.invalid', '{}', 'authenticated', 'authenticated'),
    (carol, 'carol@test.invalid', '{}', 'authenticated', 'authenticated');

  -- People can't change when they were last active or warned.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  update public.profiles set last_active_at = now() - interval '10 years', inactive_warned_at = now() where user_id = alice;
  execute 'reset role';
  select count(*) into n from public.profiles
  where user_id = alice and last_active_at > now() - interval '1 minute' and inactive_warned_at is null;
  if n <> 1 then raise exception 'FAIL: Spec §4 Inactive accounts: people can''t set last_active_at or inactive_warned_at'; end if;

  -- Alice: just short of 18 months. Bob: 18 months unused. Carol: warned 31 days ago and still unused.
  update public.profiles set last_active_at = now() - interval '18 months' + interval '1 day' where user_id = alice;
  update public.profiles set last_active_at = now() - interval '18 months' - interval '1 day' where user_id = bob;
  update public.profiles set last_active_at = now() - interval '20 months', inactive_warned_at = now() - interval '31 days'
  where user_id = carol;
  -- One old deleted task, for the folding.
  insert into public.tasks (user_id, title, deleted_at) values (alice, 'old', now() - interval '100 days');

  perform public.tidy_up();

  select count(*) into n from public.notifications where user_id = alice and kind = 'inactive_warning';
  if n <> 0 then raise exception 'FAIL: Spec §4 Inactive accounts: no alert before 18 months'; end if;
  select count(*) into n from public.notifications where user_id = bob and kind = 'inactive_warning' and deleted_at is null;
  if n <> 1 then raise exception 'FAIL: Spec §4 Inactive accounts: an alert at 18 months (% found)', n; end if;
  select count(*) into n from auth.users where id = carol;
  if n <> 0 then raise exception 'FAIL: Spec §4 Inactive accounts: deleted 30 days after the alert when still unused'; end if;
  select count(*) into n from public.profiles where user_id = carol;
  if n <> 0 then raise exception 'FAIL: Spec §4 Inactive accounts: deleted the same way as Delete My Account'; end if;
  select count(*) into n from auth.users where id in (alice, bob);
  if n <> 2 then raise exception 'FAIL: Spec §4 Inactive accounts: an account within its 30 days is kept'; end if;
  select coalesce(sum(tasks_created), 0) into n from public.lifetime_tally where user_id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Trophies stay right: the nightly tidy folds an old deleted task into the tally'; end if;

  -- Sent once, and the 7-day alert expiry leaves it.
  update public.notifications set sent_at = now() - interval '8 days' where user_id = bob and kind = 'inactive_warning';
  perform public.expire_notifications();
  perform public.tidy_up();
  select count(*) into n from public.notifications where user_id = bob and kind = 'inactive_warning' and deleted_at is null;
  if n <> 1 then raise exception 'FAIL: Spec §4 Inactive accounts: the alert is sent once and stays (% found)', n; end if;

  -- Bob comes back: the warning and its alert go, and his 18 months start over.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  perform public.note_active();
  execute 'reset role';
  select last_active_at into t from public.profiles where user_id = bob and inactive_warned_at is null;
  if t is null or t < now() - interval '1 minute' then
    raise exception 'FAIL: Spec §4 Inactive accounts: using the account clears the warning';
  end if;
  select count(*) into n from public.notifications where user_id = bob and kind = 'inactive_warning' and deleted_at is null;
  if n <> 0 then raise exception 'FAIL: Spec §4 Inactive accounts: using the account clears the alert'; end if;

  -- Warned 31 days ago but used since: kept.
  update public.profiles set inactive_warned_at = now() - interval '31 days', last_active_at = now() - interval '1 day'
  where user_id = alice;
  perform public.tidy_up();
  select count(*) into n from auth.users where id = alice;
  if n <> 1 then raise exception 'FAIL: Spec §4 Inactive accounts: an account used after the alert is kept'; end if;

  -- Signed-out visitors can't call it.
  begin
    execute 'set local role anon';
    perform public.note_active();
    raise exception 'FAIL: Spec §8: signed-out visitors cannot note activity';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  raise exception 'PASS: all inactive account checks passed (test data rolled back)';
end
$$;
