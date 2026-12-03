-- The lifetime tally contract, server side (SPEC §4 Keeping the database small, Trophies stay right): for each case in
-- src/tests/support/tallyCases.json, the nightly fold removes exactly the listed rows and adds exactly the listed tally.
-- The device side of the same cases is src/tests/unit/trophies/tallyContract.test.ts. npm run test:db puts the cases
-- in for __TALLY_CASES__. Always rolls back.
do $$
declare
  data constant jsonb := '__TALLY_CASES__';
  me constant uuid := (data->>'me')::uuid;
  bob constant uuid := (data->>'bob')::uuid;
  deleted_cutoff constant timestamptz := (data->'cutoffs'->>'deleted')::timestamptz;
  finished_cutoff constant timestamptz := (data->'cutoffs'->>'finished')::timestamptz;
  -- Parents before children.
  tables constant text[] := array['vault_buckets', 'vault_items', 'quests', 'quest_logs', 'habits', 'habit_logs', 'routines',
    'routine_runs', 'events', 'event_invites', 'invite_recipients', 'tasks'];
  counters constant text[] := array['tasks_created', 'tasks_completed', 'habits_created', 'habit_checkins', 'routines_finished',
    'quests_finished', 'vault_items', 'vault_buckets', 'best_habit_streak', 'best_routine_streak'];
  c jsonb;
  r jsonb;
  t text;
  k text;
  cols text;
  n int;
  got jsonb;
begin
  for c in select * from jsonb_array_elements(data->'cases') loop
    delete from auth.users where id in (me, bob);
    insert into auth.users (id, email, raw_user_meta_data, aud, role) values
      (me, 'me@test.invalid', '{}', 'authenticated', 'authenticated'),
      (bob, 'bob@test.invalid', '{}', 'authenticated', 'authenticated');
    -- Triggers off, so the cases' own created_at and updated_at stay.
    set local session_replication_role = replica;
    foreach t in array tables loop
      for r in select * from jsonb_array_elements(coalesce(c->'rows'->t, '[]')) loop
        select string_agg(quote_ident(x), ', ') into cols from jsonb_object_keys(r) x;
        execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', t, cols, cols, t)
          using r;
      end loop;
    end loop;
    set local session_replication_role = origin;

    perform public.tidy_trophy_rows(deleted_cutoff, finished_cutoff);

    foreach t in array tables loop
      continue when t = 'invite_recipients';
      for r in select * from jsonb_array_elements(coalesce(c->'rows'->t, '[]')) loop
        execute format('select count(*) from public.%I where id = $1', t) into n using (r->>'id')::uuid;
        if (n = 0) <> (c->'removed' ? (r->>'id')) then
          raise exception 'FAIL: Spec §4 tally contract, %: % % should %', c->>'name', t, r->>'id',
            case when n = 0 then 'stay' else 'be removed' end;
        end if;
      end loop;
    end loop;

    select to_jsonb(l) into got from public.lifetime_tally l where user_id = me;
    foreach k in array counters loop
      if coalesce((c->'tally'->>k)::int, 0) <> coalesce((got->>k)::int, 0) then
        raise exception 'FAIL: Spec §4 tally contract, %: % is % (expected %)', c->>'name', k, got->>k, coalesce(c->'tally'->>k, '0');
      end if;
    end loop;
    if coalesce(c->'tally'->'quest_months', '{}') <> coalesce(got->'quest_months', '{}') then
      raise exception 'FAIL: Spec §4 tally contract, %: quest_months is % (expected %)', c->>'name', got->'quest_months', c->'tally'->'quest_months';
    end if;
    foreach k in array array['quest_energies', 'adulting_cancelled_months'] loop
      if coalesce(c->'tally'->k, '[]') <> coalesce(got->k, '[]') then
        raise exception 'FAIL: Spec §4 tally contract, %: % is % (expected %)', c->>'name', k, got->k, coalesce(c->'tally'->k, '[]');
      end if;
    end loop;
    -- Devices rely on this: everything before the cutoffs has been counted.
    if (got->>'deleted_before')::timestamptz is distinct from deleted_cutoff
      or (got->>'finished_before')::timestamptz is distinct from finished_cutoff then
      raise exception 'FAIL: Spec §4 tally contract, %: the cutoffs move once everything older is counted', c->>'name';
    end if;
  end loop;

  raise exception 'PASS: lifetime tally contract holds for % cases (test data rolled back)', jsonb_array_length(data->'cases');
end
$$;
