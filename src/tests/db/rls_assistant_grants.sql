-- Checks for the assistant connector's saved choices (SPEC §10 Assistant connector). Always rolls back.
-- Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  g record;
  n int;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{}', 'authenticated', 'authenticated');

  execute 'set local role authenticated';
  -- Alice, signed in to the app, allows Claude to add things but not delete.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.save_assistant_grant('claude-client', 'Claude', true, false);
  select count(*) into n from public.my_assistants();
  if n <> 1 then raise exception 'FAIL: Spec §10: the consent page saves my choice for the assistant'; end if;
  if not public.has_assistant_grant('claude-client') then raise exception 'FAIL: Spec §10: an assistant I allowed goes straight through'; end if;
  -- Choosing again replaces the earlier choice.
  perform public.save_assistant_grant('claude-client', 'Claude', true, true);
  select count(*) into n from public.my_assistants();
  if n <> 1 then raise exception 'FAIL: Spec §10: one live choice per assistant'; end if;
  perform public.save_assistant_grant('claude-client', 'Claude', true, false);

  -- The table itself is closed to signed-in people.
  begin
    perform 1 from public.assistant_grants;
    raise exception 'FAIL: Spec §10: assistant_grants is reached only through its functions';
  exception when insufficient_privilege then null;
  end;

  -- Claude's own sign-in sees only its own choice, and can't widen it, list assistants or disconnect.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  select * into g from public.assistant_grant();
  if g.can_write is distinct from true or g.can_delete is distinct from false then
    raise exception 'FAIL: Spec §10: the connector reads the calling assistant''s own choice';
  end if;
  begin
    perform public.save_assistant_grant('claude-client', 'Claude', true, true);
    raise exception 'FAIL: Spec §10: an assistant can never widen what it may do';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.disconnect_assistant('claude-client');
    raise exception 'FAIL: Spec §10: an assistant can''t disconnect from its own sign-in';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.my_assistants();
  if n <> 0 then raise exception 'FAIL: Spec §10: Connected assistants is not readable from an assistant''s sign-in'; end if;

  -- Another assistant of Alice's that she never allowed gets nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'other-client')::text, true);
  select count(*) into n from public.assistant_grant();
  if n <> 0 then raise exception 'FAIL: Spec §10: an assistant I never allowed has no choice saved'; end if;

  -- Bob's sign-in with the same client sees nothing of Alice's.
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  select count(*) into n from public.assistant_grant();
  if n <> 0 then raise exception 'FAIL: Spec §10: one person''s choice never reaches another person'; end if;

  -- Disconnect ends the choice, so the connector refuses the next call.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.disconnect_assistant('claude-client');
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  select * into g from public.assistant_grant();
  if g.ended is distinct from true then raise exception 'FAIL: Spec §10: Disconnect means the assistant''s next call is refused'; end if;
  -- Allowing it again starts a new live choice.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.save_assistant_grant('claude-client', 'Claude', false, false);
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated', 'client_id', 'claude-client')::text, true);
  select * into g from public.assistant_grant();
  if g.ended or g.can_write then raise exception 'FAIL: Spec §10: connecting again uses the new choice'; end if;

  raise exception 'PASS: all assistant grant checks passed (test data rolled back)';
end
$$;
