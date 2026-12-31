-- Checks for moving a repeating event with guests (SPEC §5 Calendar, Dragging). Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  eve   constant uuid := '44444444-4444-4444-4444-444444444444';
  club  constant uuid := 'eeeeeeee-0000-4000-8000-000000000081';
  past  constant uuid := 'eeeeeeee-0000-4000-8000-000000000082';
  mon   constant date := date_trunc('week', current_date)::date + 7;
  c record;
  n int;
  ev public.events;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{}', 'authenticated', 'authenticated'),
    (eve,   'eve@test.invalid',   '{}', 'authenticated', 'authenticated');
  insert into public.connections (user_id, friend_id) values (alice, bob), (bob, alice);
  insert into public.events (id, user_id, title, notes, start_date, start_time, end_date, end_time, repeat, reminder_minutes, show_guests)
    values (club, alice, 'Club', 'Bring cake', mon, '18:00', mon, '19:00', 'weekly', 30, false);

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.invite_people(club, '[{"user_id": "22222222-2222-2222-2222-222222222222"}]'::jsonb);
  select * into c from public.invite_people(club, '[{"email": "carol@test.invalid", "name": "Carol"}]'::jsonb);
  perform public.guest_respond(c.invite_id, c.token, 'maybe');
  execute 'reset role';
  update public.event_invites i set response = 'yes' where i.event_id = club and i.name is distinct from 'Carol';
  delete from public.outbound_messages where user_id = alice;

  -- Someone else can't move it, even an invited person.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  begin
    perform public.split_series(club, past, mon + 13, mon + 16, '18:00', mon + 16, '19:00', null);
    raise exception 'FAIL: Spec §8: only the host moves a series';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.join_series(club, past, mon + 1, '18:00', mon + 1, '19:00', null);
    raise exception 'FAIL: Spec §8: only the host puts a series back';
  exception when insufficient_privilege then null;
  end;

  -- Alice moves the third Monday and all after it to Thursdays; asking twice changes nothing more.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.split_series(club, past, mon + 13, mon + 17, '18:00', mon + 17, '19:00', null);
  perform public.split_series(club, past, mon + 13, mon + 17, '18:00', mon + 17, '19:00', null);
  select * into ev from public.events where id = past;
  if ev.title <> 'Club' or ev.notes <> 'Bring cake' or ev.start_date <> mon or ev.repeat_until <> mon + 13 or ev.reminder_minutes <> 30 or ev.show_guests then
    raise exception 'FAIL: Spec §5 Calendar, Dragging: the earlier days keep everything about the event, and end';
  end if;
  select count(*) into n from public.events where id = club and start_date = mon + 17 and repeat_until is null;
  if n <> 1 then raise exception 'FAIL: Spec §5 Calendar, Dragging: the moved days keep the event'; end if;
  select count(*) into n from public.event_invites where event_id = past and deleted_at is null and token_hash is null
    and ((name = 'Carol' and response = 'maybe') or (name is distinct from 'Carol' and response = 'yes'));
  if n <> 2 then raise exception 'FAIL: Spec §5 Calendar, Dragging: the earlier days keep the guests and their answers (got %)', n; end if;
  execute 'reset role';
  select count(*) into n from public.outbound_messages where user_id = alice;
  if n <> 0 then raise exception 'FAIL: Spec §2 Confirm before impact: moving a series messages no one by itself'; end if;

  -- Bob sees both parts without answering again; Carol's link opens the moved days with her answer.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.events where id in (club, past);
  if n <> 2 then raise exception 'FAIL: Spec §5 Calendar, Dragging: an invited person keeps the earlier days and gets the moved ones (got %)', n; end if;
  select count(*) into n from public.guest_invite(c.invite_id, c.token) g where g.start_date = mon + 17 and g.response = 'maybe';
  if n <> 1 then raise exception 'FAIL: Spec §5 Calendar, Dragging: a guest''s link and answer stay with the moved days'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
  select count(*) into n from public.events where id in (club, past);
  if n <> 0 then raise exception 'FAIL: Spec §8: someone who isn''t invited sees neither part'; end if;

  -- Undo: one series again, and the earlier part and its guest list are gone.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.join_series(club, past, mon, '18:00', mon, '19:00', null);
  select count(*) into n from public.events where id = club and start_date = mon and repeat_until is null;
  if n <> 1 then raise exception 'FAIL: Spec §2 Undo: the series is back as it was'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.events where id in (club, past);
  if n <> 1 then raise exception 'FAIL: Spec §2 Undo: an invited person has one series again (got %)', n; end if;

  raise exception 'PASS: all series with guests checks passed (test data rolled back)';
end
$$;
