-- Checks for comments on shared Vault items: who reads and writes them, alerts and pushes, likes, moving an item, and
-- deleting my data (SPEC §5 The Vault, Comments; §8). Always rolls back. Run: npm run test:db
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob   constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  dave  constant uuid := '44444444-4444-4444-4444-444444444444';
  c1 constant uuid := '55555555-5555-5555-5555-555555555555';
  r1 constant uuid := '66666666-6666-6666-6666-666666666666';
  shared_b uuid;
  private_b uuid;
  item uuid;
  other uuid;
  gone timestamptz;
  n int;
  r record;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (alice, 'alice@test.invalid', '{"full_name": "Alice Able"}', 'authenticated', 'authenticated'),
    (bob,   'bob@test.invalid',   '{"full_name": "Bob Baker"}', 'authenticated', 'authenticated'),
    (carol, 'carol@test.invalid', '{"full_name": "Carol Cole"}', 'authenticated', 'authenticated'),
    (dave,  'dave@test.invalid',  '{"full_name": "Dave Day"}', 'authenticated', 'authenticated');
  insert into public.connections (user_id, friend_id) values (alice, bob), (bob, alice), (alice, carol), (carol, alice);
  insert into public.vault_buckets (user_id, name, position) values (alice, 'Website', 9) returning id into shared_b;
  insert into public.vault_buckets (user_id, name, position) values (alice, 'Private', 10) returning id into private_b;
  insert into public.vault_items (user_id, bucket_id, title, added_by) values (alice, shared_b, 'New header', alice) returning id into item;
  insert into public.vault_items (user_id, bucket_id, title, added_by) values (alice, shared_b, 'Other', alice) returning id into other;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  perform public.share_vault_bucket(shared_b, bob);
  perform public.share_vault_bucket(shared_b, carol);

  -- Bob comments (claiming another name and bucket, which the server ignores); Alice replies.
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  insert into public.vault_comments (id, user_id, item_id, bucket_id, body, author_name) values (c1, bob, item, private_b, 'Smaller?', 'Alice Able');
  select * into r from public.vault_comments where id = c1;
  if r.bucket_id <> shared_b or r.author_name <> 'Bob Baker' then raise exception 'FAIL: Spec §5 Comments: the server sets the bucket and who said it'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  insert into public.vault_comments (id, user_id, item_id, bucket_id, parent_id, body) values (r1, alice, item, shared_b, c1, 'Yes');
  begin
    insert into public.vault_comments (item_id, bucket_id, parent_id, body) values (item, shared_b, r1, 'Too deep');
    raise exception 'FAIL: Spec §5 Comments: replies are one level deep';
  exception when check_violation then null;
  end;
  begin
    insert into public.vault_comments (item_id, bucket_id, parent_id, body) values (other, shared_b, c1, 'Wrong item');
    raise exception 'FAIL: Spec §5 Comments: a reply is on the same item as its comment';
  exception when check_violation then null;
  end;
  begin
    insert into public.vault_comments (user_id, item_id, bucket_id, body) values (bob, item, shared_b, 'Not me');
    raise exception 'FAIL: Spec §8: nobody comments as someone else';
  exception when insufficient_privilege then null;
  end;

  -- Only the author changes a comment.
  update public.vault_comments set body = 'Changed' where id = c1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: Spec §5 Comments: only the author edits a comment'; end if;

  -- Carol isn't connected to Bob, and still sees who said what.
  perform set_config('request.jwt.claims', json_build_object('sub', carol, 'role', 'authenticated')::text, true);
  select count(*) into n from public.vault_comments where author_name in ('Bob Baker', 'Alice Able');
  if n <> 2 then raise exception 'FAIL: Spec §5 Comments: everyone in the bucket reads them with names (got %)', n; end if;

  -- Dave has no access: he reads nothing and can't comment or like.
  perform set_config('request.jwt.claims', json_build_object('sub', dave, 'role', 'authenticated')::text, true);
  select count(*) into n from public.vault_comments;
  if n <> 0 then raise exception 'FAIL: Spec §8: comments are only for people in the bucket'; end if;
  begin
    insert into public.vault_comments (item_id, bucket_id, body) values (item, shared_b, 'Hello');
    raise exception 'FAIL: Spec §8: only people in the bucket comment';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.vault_comment_likes (comment_id, bucket_id) values (c1, shared_b);
    raise exception 'FAIL: Spec §8: only people in the bucket like comments';
  exception when insufficient_privilege then null;
  end;

  -- Likes: Alice likes Bob's comment; Bob can't like his own.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  insert into public.vault_comment_likes (comment_id, bucket_id) values (c1, shared_b);
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  select count(*) into n from public.vault_comment_likes where comment_id = c1 and liker_name = 'Alice Able';
  if n <> 1 then raise exception 'FAIL: Spec §5 Comments: people see who liked a comment'; end if;
  begin
    insert into public.vault_comment_likes (comment_id, bucket_id) values (c1, shared_b);
    raise exception 'FAIL: Spec §5 Comments: nobody likes their own comment';
  exception when check_violation then null;
  end;

  -- An edit arrives as an upsert: it's marked edited and alerts nobody again.
  insert into public.vault_comments (id, user_id, item_id, bucket_id, body) values (c1, bob, item, shared_b, 'Smaller header?')
  on conflict (id) do update set body = excluded.body;
  execute 'reset role';
  select * into r from public.vault_comments where id = c1;
  if r.body <> 'Smaller header?' or r.edited_at is null then raise exception 'FAIL: Spec §5 Comments: an edit is saved and marked edited'; end if;

  -- Alerts: one each for everyone but the author; a like sends none.
  select count(*) into n from public.notifications where kind = 'vault_comment' and item_id = c1 and user_id in (alice, carol) and title = 'Bob Baker commented on New header';
  if n <> 2 then raise exception 'FAIL: Spec §5 Comments: a comment alerts everyone else in the bucket (got %)', n; end if;
  select count(*) into n from public.notifications where kind = 'vault_reply' and item_id = r1 and user_id in (bob, carol);
  if n <> 2 then raise exception 'FAIL: Spec §5 Comments: a reply alerts everyone else in the bucket (got %)', n; end if;
  select count(*) into n from public.notifications where kind like 'vault\_%' and kind <> 'vault_shared' and user_id in (alice, bob, carol, dave);
  if n <> 4 then raise exception 'FAIL: Spec §5 Comments: nobody is alerted twice, about their own comment, or about likes (got %)', n; end if;

  -- Pushes: they go out with the other people alerts, once.
  perform public.send_connection_pushes();
  select count(*) into n from public.notifications where item_id in (c1, r1) and pushed_at is null;
  if n <> 0 then raise exception 'FAIL: Spec §6: comments and replies are pushed'; end if;

  -- Deleting a comment takes its alerts back; Undo returns them.
  gone := clock_timestamp();
  update public.vault_comments set deleted_at = gone where id = c1;
  select count(*) into n from public.notifications where item_id = c1 and deleted_at is null;
  if n <> 0 then raise exception 'FAIL: Spec §5 Comments: a deleted comment takes its alerts back'; end if;
  update public.vault_comments set deleted_at = null where id = c1;
  select count(*) into n from public.notifications where item_id = c1 and deleted_at is null;
  if n <> 2 then raise exception 'FAIL: Spec §5 Comments: Undo brings the alerts back'; end if;

  -- Moving the item to a private bucket takes its comments and likes along, out of Bob's sight.
  update public.vault_items set bucket_id = private_b where id = item;
  select count(*) into n from public.vault_comments where item_id = item and bucket_id = private_b;
  if n <> 2 then raise exception 'FAIL: Spec §5 Comments: comments move with their item'; end if;
  execute 'set local role authenticated';
  select count(*) into n from public.vault_comments;
  if n <> 0 then raise exception 'FAIL: Spec §8: comments moved to a private bucket are private'; end if;
  select count(*) into n from public.vault_comment_likes;
  if n <> 0 then raise exception 'FAIL: Spec §8: likes moved to a private bucket are private'; end if;
  execute 'reset role';
  update public.vault_items set bucket_id = shared_b where id = item;

  -- Delete my data (Vault) empties Bob's comments; Alice's reply stays. Deleting Alice's account empties hers.
  execute 'set local role authenticated';
  perform public.delete_my_data(array['vault']);
  execute 'reset role';
  select * into r from public.vault_comments where id = c1;
  if r.body <> '' or r.deleted_at is null or r.author_name is not null then raise exception 'FAIL: Spec §5 Comments: Delete my data removes what I wrote'; end if;
  select count(*) into n from public.vault_comments where id = r1 and body = 'Yes' and deleted_at is null;
  if n <> 1 then raise exception 'FAIL: Spec §5 Comments: other people''s replies stay'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', carol, 'role', 'authenticated')::text, true);
  insert into public.vault_comments (item_id, bucket_id, body) values (item, shared_b, 'From Carol');
  execute 'reset role';
  perform public.delete_account_of(carol);
  select count(*) into n from public.vault_comments where item_id = item and user_id is null and body = '' and deleted_at is not null and author_name is null;
  if n <> 1 then raise exception 'FAIL: Spec §5 Comments: a deleted account''s comments are emptied'; end if;

  -- Once the tidy removes a deleted comment, its thread still takes replies.
  delete from public.vault_comments where id = c1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  insert into public.vault_comments (item_id, bucket_id, parent_id, body) values (item, shared_b, c1, 'Still here');
  execute 'reset role';

  -- The owner of the bucket, with a comment and a like of their own in it, can delete their account.
  insert into public.vault_comments (id, user_id, item_id, bucket_id, body) values (gen_random_uuid(), bob, item, shared_b, 'Liked by Alice') returning id into other;
  insert into public.vault_comment_likes (user_id, comment_id, bucket_id) values (alice, other, shared_b);
  perform public.delete_account_of(alice);
  select count(*) into n from public.vault_comments where item_id = item;
  if n <> 0 then raise exception 'FAIL: Spec §5 Comments: a deleted bucket takes its comments'; end if;

  raise exception 'PASS: all Vault comment checks passed (test data rolled back)';
end
$$;
