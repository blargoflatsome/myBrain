-- Checks for the assistant connector's call limits and action log (SPEC §10 Assistant connector, Rules). Always rolls back.
-- Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  n int;
  r record;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{}', 'authenticated', 'authenticated');

  -- Backdated rows need the updated_at trigger off while they go in (it sets created_at to now).
  alter table public.assistant_calls disable trigger assistant_calls_set_updated_at;
  alter table public.assistant_actions disable trigger assistant_actions_set_updated_at;
  -- Alice's Claude has made 299 calls this hour, and ChatGPT 650 earlier today.
  insert into public.assistant_calls (user_id, client_id, created_at)
  select alice, 'claude-client', now() - interval '10 minutes' from generate_series(1, 299);
  insert into public.assistant_calls (user_id, client_id, created_at)
  select alice, 'chatgpt-client', now() - interval '5 hours' from generate_series(1, 650);
  -- A call from two days ago is cleared away and counts for nothing.
  insert into public.assistant_calls (user_id, client_id, created_at) values (alice, 'claude-client', now() - interval '2 days');
  insert into public.assistant_actions (user_id, client_id, tool, summary, created_at)
  values (alice, 'claude-client', 'create_task', 'Old', now() - interval '31 days');
  alter table public.assistant_calls enable trigger assistant_calls_set_updated_at;
  alter table public.assistant_actions enable trigger assistant_actions_set_updated_at;

  execute 'set local role authenticated';

  -- The tables themselves are closed to signed-in people.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  begin
    perform 1 from public.assistant_calls;
    raise exception 'FAIL: Spec §10: assistant_calls is reached only through its functions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.assistant_actions;
    raise exception 'FAIL: Spec §10: assistant_actions is reached only through its functions';
  exception when insufficient_privilege then null;
  end;
  -- My own app sign-in (no client_id) can't count calls or write the log.
  begin
    perform public.assistant_call();
    raise exception 'FAIL: Spec §10: only an assistant''s sign-in counts calls';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_log('delete_item', 'Deleted everything');
    raise exception 'FAIL: Spec §10: only an assistant''s sign-in writes the action log';
  exception when insufficient_privilege then null;
  end;

  -- Claude's 300th call this hour goes through; its 301st is refused.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  perform public.assistant_call();
  begin
    perform public.assistant_call();
    raise exception 'FAIL: Spec §10: at most 300 calls an hour per assistant';
  exception when sqlstate 'P0429' then null;
  end;

  -- Another assistant of Alice's still has room this hour, up to 1,000 calls a day for Alice in all.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'gemini-client')::text, true);
  for i in 1..50 loop perform public.assistant_call(); end loop;
  begin
    perform public.assistant_call();
    raise exception 'FAIL: Spec §10: at most 1,000 calls a day per person';
  exception when sqlstate 'P0429' then null;
  end;

  -- Bob isn't held back by Alice's calls.
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  perform public.assistant_call();

  -- Claude records a change; it's kept under Claude's own client id.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  perform public.assistant_log('create_task', 'Added the task “Call the dentist”');
  select count(*) into n from public.my_assistant_actions();
  if n <> 0 then raise exception 'FAIL: Spec §10: the action log is not readable from an assistant''s sign-in'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_assistant_actions();
  if n <> 1 then raise exception 'FAIL: Spec §10: the Account page lists only the last 30 days'; end if;
  select * into r from public.my_assistant_actions();
  if r.client_id is distinct from 'claude-client' or r.tool is distinct from 'create_task' or r.summary not like 'Added the task%' then
    raise exception 'FAIL: Spec §10: every change is recorded with the assistant, the tool and a one-line summary';
  end if;

  -- Bob sees none of Alice's log.
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_assistant_actions();
  if n <> 0 then raise exception 'FAIL: Spec §10: one person''s action log never reaches another person'; end if;

  -- Entries older than 30 days are cleared as new ones are written.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  perform public.assistant_log('complete_task', 'Crossed off “Call the dentist”');
  execute 'reset role';
  select count(*) into n from public.assistant_actions where user_id = alice and summary = 'Old';
  if n <> 0 then raise exception 'FAIL: Spec §10: the action log is kept 30 days'; end if;

  raise exception 'PASS: all assistant action checks passed (test data rolled back)';
end
$$;
