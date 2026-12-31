-- SPEC §5 The Vault, Comments (2026-12-30, user): people sharing a bucket discuss its items. Comments with one level of
-- replies, likes, and an alert under the bell (also pushed) to everyone else in the bucket for each new comment or reply.
-- Only adds: main's app doesn't read these tables, and its calls to the functions changed here work as before.

-- 1. The buckets I can see: mine and ones shared with me. Asked once per query, not once per row.
create function public.my_vault_buckets()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select b.id from public.vault_buckets b where b.user_id = auth.uid()
  union
  select s.bucket_id from public.vault_shares s where s.member = auth.uid() and s.deleted_at is null;
$$;
revoke all on function public.my_vault_buckets() from public, anon;
grant execute on function public.my_vault_buckets() to authenticated;

-- 2. Comments. user_id is the author: empty once their account is gone. bucket_id follows the item (set by the server).
create table public.vault_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  item_id uuid not null references public.vault_items (id) on delete cascade,
  bucket_id uuid not null references public.vault_buckets (id) on delete cascade,
  -- No foreign key: replies outlive the comment they answer, which shows as "Comment deleted".
  parent_id uuid check (parent_id <> id),
  body text not null check (length(body) <= 2000 and (deleted_at is not null or btrim(body) <> '')),
  -- The author's name, kept here so everyone in the bucket sees who said what, connected or not, and offline.
  author_name text check (length(author_name) <= 200),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index vault_comments_item_idx on public.vault_comments (item_id);
create index vault_comments_bucket_idx on public.vault_comments (bucket_id, updated_at);
create index vault_comments_user_idx on public.vault_comments (user_id);

create table public.vault_comment_likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  comment_id uuid not null references public.vault_comments (id) on delete cascade,
  bucket_id uuid not null references public.vault_buckets (id) on delete cascade,
  liker_name text check (length(liker_name) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint vault_comment_likes_once unique (comment_id, user_id)
);
create index vault_comment_likes_bucket_idx on public.vault_comment_likes (bucket_id, updated_at);
create index vault_comment_likes_user_idx on public.vault_comment_likes (user_id);

create trigger vault_comments_set_updated_at before insert or update on public.vault_comments
  for each row execute function public.set_updated_at();
create trigger vault_comment_likes_set_updated_at before insert or update on public.vault_comment_likes
  for each row execute function public.set_updated_at();

-- 3. Everyone in the bucket reads them; I write only my own.
alter table public.vault_comments enable row level security;
create policy "vault_comments: people in the bucket can read" on public.vault_comments for select to authenticated
  using (bucket_id in (select public.my_vault_buckets()));
create policy "vault_comments: author can insert" on public.vault_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()));
create policy "vault_comments: author can update" on public.vault_comments for update to authenticated
  using (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()))
  with check (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()));
revoke all on public.vault_comments from anon, authenticated;
grant select, insert, update on public.vault_comments to authenticated;

alter table public.vault_comment_likes enable row level security;
create policy "vault_comment_likes: people in the bucket can read" on public.vault_comment_likes for select to authenticated
  using (bucket_id in (select public.my_vault_buckets()));
create policy "vault_comment_likes: liker can insert" on public.vault_comment_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()));
create policy "vault_comment_likes: liker can update" on public.vault_comment_likes for update to authenticated
  using (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()))
  with check (user_id = (select auth.uid()) and bucket_id in (select public.my_vault_buckets()));
revoke all on public.vault_comment_likes from anon, authenticated;
grant select, insert, update on public.vault_comment_likes to authenticated;

-- 4. What the server decides: the bucket, the name, the times, and that who, where and what it answers never change.
-- The device uploads with an upsert, so the insert part also runs for a comment that's already here (an edit).
-- Runs after set_updated_at (triggers go in name order), so created_at can tell apart comments sent together.
create function public.vault_comment_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  parent public.vault_comments;
begin
  if tg_op = 'UPDATE' then
    new.item_id := old.item_id;
    new.parent_id := old.parent_id;
    if new.user_id is not null then new.user_id := old.user_id; end if;
    new.edited_at := case when new.body is distinct from old.body and new.body <> '' then now() else old.edited_at end;
    -- Emptied for good (Delete my data, a deleted account): the name goes too.
    new.author_name := case when new.body = '' then null else old.author_name end;
  else
    new.created_at := clock_timestamp();
    new.edited_at := null;
    new.author_name := (select left(p.display_name, 200) from public.profiles p where p.user_id = new.user_id);
    if new.parent_id is not null and not exists (select 1 from public.vault_comments c where c.id = new.id) then
      select * into parent from public.vault_comments c where c.id = new.parent_id;
      -- A deleted comment the tidy has removed still holds its thread, as long as someone else's reply does.
      if parent.id is null then
        if not exists (select 1 from public.vault_comments c where c.parent_id = new.parent_id and c.item_id = new.item_id) then
          raise exception 'Replies answer a comment on the same item' using errcode = '23514';
        end if;
      elsif parent.item_id <> new.item_id or parent.parent_id is not null then
        raise exception 'Replies answer a comment on the same item' using errcode = '23514';
      end if;
    end if;
  end if;
  select i.bucket_id into new.bucket_id from public.vault_items i where i.id = new.item_id;
  if new.bucket_id is null then
    -- Deleting an account can clear the author just after the item went: let it, or the account couldn't be deleted.
    if tg_op = 'INSERT' then raise exception 'Not available' using errcode = '42501'; end if;
    new.bucket_id := old.bucket_id;
  end if;
  return new;
end;
$$;
revoke all on function public.vault_comment_rules() from public, anon, authenticated;
create trigger vault_comments_then_rules before insert or update on public.vault_comments
  for each row execute function public.vault_comment_rules();

create function public.vault_comment_like_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  liked public.vault_comments;
begin
  if tg_op = 'UPDATE' then
    new.comment_id := old.comment_id;
    if new.user_id is not null then new.user_id := old.user_id; end if;
    new.liker_name := case when new.user_id is null then null else old.liker_name end;
  else
    new.liker_name := (select left(p.display_name, 200) from public.profiles p where p.user_id = new.user_id);
  end if;
  select * into liked from public.vault_comments c where c.id = new.comment_id;
  if liked.id is null then
    -- As for comments: an account being deleted may clear the liker just after the comment went.
    if tg_op = 'INSERT' then raise exception 'Not available' using errcode = '42501'; end if;
    new.bucket_id := old.bucket_id;
    return new;
  end if;
  if tg_op = 'INSERT' and liked.user_id = new.user_id then
    raise exception 'Nobody likes their own comment' using errcode = '23514';
  end if;
  new.bucket_id := liked.bucket_id;
  return new;
end;
$$;
revoke all on function public.vault_comment_like_rules() from public, anon, authenticated;
create trigger vault_comment_likes_then_rules before insert or update on public.vault_comment_likes
  for each row execute function public.vault_comment_like_rules();

-- 5. An item moved to another bucket takes its comments along.
create function public.move_vault_comments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.vault_comments set bucket_id = new.bucket_id where item_id = new.id;
  update public.vault_comment_likes l set bucket_id = new.bucket_id
  from public.vault_comments c where c.id = l.comment_id and c.item_id = new.id;
  return null;
end;
$$;
revoke all on function public.move_vault_comments() from public, anon, authenticated;
create trigger vault_items_move_comments after update of bucket_id on public.vault_items
  for each row when (old.bucket_id is distinct from new.bucket_id) execute function public.move_vault_comments();

-- 6. Alerts: each new comment or reply, to everyone else in the bucket. Deleting one takes its alerts back; Undo returns
-- the ones that deletion took (they carry its exact time), not ones cleared by hand.
create function public.vault_comment_alerts()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  item public.vault_items;
  who uuid;
begin
  if tg_op = 'UPDATE' then
    if new.deleted_at is not null and old.deleted_at is null then
      update public.notifications set deleted_at = new.deleted_at
      where item_id = new.id and kind in ('vault_comment', 'vault_reply') and deleted_at is null;
    elsif new.deleted_at is null and old.deleted_at is not null then
      update public.notifications set deleted_at = null
      where item_id = new.id and kind in ('vault_comment', 'vault_reply') and deleted_at = old.deleted_at;
    end if;
    return null;
  end if;
  if new.deleted_at is not null then return null; end if;
  select i.* into item from public.vault_items i join public.vault_buckets b on b.id = i.bucket_id
  where i.id = new.item_id and i.deleted_at is null and b.deleted_at is null;
  if item.id is null then return null; end if;
  for who in
    select b.user_id from public.vault_buckets b where b.id = new.bucket_id
    union
    select s.member from public.vault_shares s where s.bucket_id = new.bucket_id and s.deleted_at is null
  loop
    continue when who = new.user_id or public.is_blocked(who, new.user_id);
    perform public.record_notification(
      who, case when new.parent_id is null then 'vault_comment' else 'vault_reply' end, new.id,
      left(coalesce(new.author_name, 'Someone') || case when new.parent_id is null then ' commented on ' else ' replied on ' end || item.title, 200),
      left(new.body, 200),
      '/vault?bucket=' || new.bucket_id || '&item=' || new.item_id || '&comment=' || new.id, now());
  end loop;
  return null;
end;
$$;
revoke all on function public.vault_comment_alerts() from public, anon, authenticated;
create trigger vault_comments_alerts after insert or update of deleted_at on public.vault_comments
  for each row execute function public.vault_comment_alerts();
-- Alerts are looked up by the comment they're about.
create index notifications_vault_comment_idx on public.notifications (item_id) where kind in ('vault_comment', 'vault_reply');

-- 7. Comments and replies are pushed too, by the job that sends the other people alerts (quiet hours hold them).
drop index public.notifications_to_push_idx;
create index notifications_to_push_idx on public.notifications (created_at)
  where pushed_at is null and deleted_at is null
    and kind in ('connection_request', 'connection_accepted', 'cheer_reactions', 'cheer_unstuck', 'db_size',
      'inactive_warning', 'vault_comment', 'vault_reply');
create or replace function public.send_connection_pushes(at timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n record;
  p public.profiles;
  subs jsonb;
  fn_url text;
  fn_secret text;
  req bigint;
  sent integer := 0;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'push_secret';
  for n in
    select * from public.notifications x
    where x.pushed_at is null and x.deleted_at is null
      and x.kind in ('connection_request', 'connection_accepted', 'cheer_reactions', 'cheer_unstuck', 'db_size',
        'inactive_warning', 'vault_comment', 'vault_reply')
    order by x.created_at limit 200
  loop
    select * into p from public.profiles where user_id = n.user_id;
    if n.read_at is not null or n.created_at < at - interval '1 day' or p.user_id is null then
      update public.notifications set pushed_at = at where id = n.id;
      continue;
    end if;
    if public.in_quiet_hours(p, at) then continue; end if;
    if p.notify_web_push and fn_url is not null and fn_secret is not null then
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into subs
      from public.push_subscriptions s where s.user_id = n.user_id and s.deleted_at is null;
      if subs is not null then
        select net.http_post(
          url := fn_url,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
          body := jsonb_build_object('subscriptions', subs, 'payload', jsonb_build_object(
            'title', n.title, 'body', n.body, 'url', n.url, 'tag', n.kind || ':' || coalesce(n.item_id::text, n.id::text),
            'priority', false))
        ) into req;
      end if;
    end if;
    update public.notifications set pushed_at = at where id = n.id;
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

-- 8. Sharing also touches the comments, so the new member's next sync downloads them.
create or replace function public.share_vault_bucket(bucket uuid, friend uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  b public.vault_buckets;
  n integer;
  owner_name text;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into b from public.vault_buckets x where x.id = bucket and x.user_id = me and x.deleted_at is null;
  if b.id is null or friend is null or friend = me or not public.are_connected(me, friend) or public.is_blocked(me, friend) then
    raise exception 'Not available' using errcode = '42501';
  end if;
  if exists (select 1 from public.vault_shares s where s.bucket_id = bucket and s.member = friend and s.deleted_at is null) then return; end if;
  select count(*) into n from public.vault_shares s where s.bucket_id = bucket and s.deleted_at is null;
  if n >= 25 then raise exception 'A bucket can be shared with 25 people at most' using errcode = 'P0429'; end if;
  insert into public.vault_shares (user_id, bucket_id, member) values (me, bucket, friend)
  on conflict (bucket_id, member) do update set deleted_at = null;
  update public.vault_buckets set updated_at = now() where id = bucket;
  update public.vault_items set updated_at = now() where bucket_id = bucket;
  update public.vault_comments set updated_at = now() where bucket_id = bucket;
  update public.vault_comment_likes set updated_at = now() where bucket_id = bucket;
  select p.display_name into owner_name from public.profiles p where p.user_id = me;
  perform public.record_notification(friend, 'vault_shared', bucket, left(coalesce(owner_name, 'Someone') || ' shared a list with you', 200),
                                     b.name, '/vault?bucket=' || bucket, now());
end;
$$;

-- 9. The nightly tidy, Delete my data (the Vault part) and deleting an account cover comments and likes.
create or replace function public.tidy_deleted(batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  deleted_cutoff constant timestamptz := now() - interval '90 days';
  t text;
  k integer;
  removed integer := 0;
begin
  foreach t in array array['inbox', 'post_its', 'item_tags', 'tags', 'people', 'habit_pauses', 'vault_shares',
    'vault_stars', 'vault_comment_likes', 'vault_comments', 'paired_devices', 'availability_exceptions', 'availability_rules', 'assistant_grants',
    'habit_logs', 'quest_logs', 'routine_step_logs'] loop
    execute format('delete from public.%I where id in (select id from public.%I where deleted_at < $1 limit $2)', t, t)
      using deleted_cutoff, batch;
    get diagnostics k = row_count; removed := removed + k;
  end loop;
  delete from public.routine_runs where id in (
    select r.id from public.routine_runs r
    where r.deleted_at < deleted_cutoff
      and not exists (select 1 from public.routine_step_logs l where l.run_id = r.id and l.deleted_at is null)
    limit batch);
  get diagnostics k = row_count; removed := removed + k;
  return removed;
end;
$$;
create or replace function public.delete_my_data(parts text[] default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  at constant timestamptz := now();
  everything constant text[] := array['tasks', 'inbox', 'quests', 'vault', 'journal', 'habits', 'routines', 'tags', 'events', 'post_its', 'people', 'connections', 'cheers'];
  chosen text[] := coalesce(parts, everything);
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if cardinality(chosen) = 0 or not chosen <@ everything then
    raise exception 'Choose what to delete' using errcode = '22023';
  end if;

  if 'tasks' = any (chosen) then
    delete from public.reminder_state where user_id = me and kind = 'task';
    delete from public.item_tags where user_id = me and item_type = 'task';
    delete from public.daily_quests where user_id = me and kind in ('task', 'sub_task');
    delete from public.tasks where user_id = me;
  end if;
  if 'inbox' = any (chosen) then
    delete from public.inbox where user_id = me;
  end if;
  if 'quests' = any (chosen) then
    delete from public.item_tags where user_id = me and item_type = 'quest';
    delete from public.daily_quests where user_id = me and kind = 'quest';
    delete from public.quests where user_id = me;
  end if;
  if 'vault' = any (chosen) then
    delete from public.item_tags where user_id = me and item_type in ('vault_item', 'vault_bucket');
    -- Items I added to other people's shared buckets stay in their lists, no longer marked as mine.
    update public.vault_items set added_by = null where added_by = me and user_id <> me;
    -- My comments and likes go everywhere. Comments are emptied, not removed, so other people's devices hear about it
    -- and their replies keep their place (the tidy removes the empty rows later).
    update public.vault_comment_likes set deleted_at = now() where user_id = me and deleted_at is null;
    update public.vault_comments set deleted_at = coalesce(deleted_at, now()), body = '' where user_id = me and body <> '';
    delete from public.vault_stars where user_id = me;
    delete from public.vault_items where user_id = me;
    delete from public.vault_buckets where user_id = me;
    perform public.create_starter_buckets(me);
  end if;
  if 'journal' = any (chosen) then
    delete from public.item_tags where user_id = me and item_type = 'journal_entry';
    delete from public.journal_entries where user_id = me;
    delete from public.journal_passkeys where user_id = me;
    delete from public.journal_keys where user_id = me;
  end if;
  if 'habits' = any (chosen) then
    delete from public.reminder_state where user_id = me and kind = 'habit';
    delete from public.item_tags where user_id = me and item_type = 'habit';
    delete from public.habits where user_id = me;
    delete from public.habit_pauses where user_id = me;
  end if;
  if 'routines' = any (chosen) then
    delete from public.reminder_state where user_id = me and kind = 'routine';
    delete from public.item_tags where user_id = me and item_type = 'routine';
    delete from public.routines where user_id = me;
  end if;
  if 'events' = any (chosen) then
    delete from public.item_tags t using public.events e
    where t.user_id = me and t.item_type = 'event' and t.item_id = e.id and e.user_id = me
      and not exists (select 1 from public.event_invites i where i.event_id = e.id and i.deleted_at is null);
    delete from public.reminder_state s using public.events e
    where s.user_id = me and s.kind = 'event' and s.item_id = e.id and e.user_id = me
      and not exists (select 1 from public.event_invites i where i.event_id = e.id and i.deleted_at is null);
    delete from public.events e
    where e.user_id = me
      and not exists (select 1 from public.event_invites i where i.event_id = e.id and i.deleted_at is null);
  end if;
  if 'tags' = any (chosen) then
    delete from public.tags where user_id = me;
  end if;
  if 'post_its' = any (chosen) then
    delete from public.post_its where user_id = me;
  end if;
  if 'people' = any (chosen) then
    delete from public.people where user_id = me;
  end if;
  if 'connections' = any (chosen) then
    delete from public.connections where user_id = me or friend_id = me;
    delete from public.connection_requests where user_id = me or to_user = me;
  end if;
  if 'cheers' = any (chosen) then
    delete from public.cheer_posts where user_id = me;
    delete from public.cheer_reactions where user_id = me;
    delete from public.cheer_blocks where user_id = me;
  end if;

  update public.profiles set data_reset_at = at where user_id = me;
  return at;
end;
$$;
create or replace function public.delete_account_of(uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.event_invites i set deleted_at = now(), response = 'dropped'
  from public.invite_recipients r where r.invite_id = i.id and r.user_id = uid and i.deleted_at is null;
  -- SPEC §5 Shared Vaults, Comments: emptied first, so other people's devices hear that they're gone.
  update public.vault_comment_likes set deleted_at = now() where user_id = uid and deleted_at is null;
  update public.vault_comments set deleted_at = coalesce(deleted_at, now()), body = '' where user_id = uid and body <> '';
  delete from auth.users where id = uid;
end;
$$;

-- 10. Live updates.
do $$
declare
  t text;
begin
  foreach t in array array['vault_comments', 'vault_comment_likes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
