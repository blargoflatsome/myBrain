-- SPEC §4 Keeping the database small, step 1 of docs/DATA_CLEANUP_PLAN.md: the nightly tidy removes old server logs
-- and long-deleted rows no trophy counts, and warns the owner of this copy when the database nears the free limit.
-- Trophy-counted rows (tasks, habits, routines, quests, events, Vault) are left alone until the lifetime tally exists.

-- Who gets the size warning. Server-only (RLS on, no policies). Set by hand in each project, never in the code:
--   insert into public.app_owner (user_id) values ('…');
create table public.app_owner (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger app_owner_set_updated_at before insert or update on public.app_owner
  for each row execute function public.set_updated_at();
alter table public.app_owner enable row level security;
revoke all on public.app_owner from anon, authenticated;

-- The size warning is pushed by the every-minute connection push job, like Cheers alerts (no second push sender).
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
      and x.kind in ('connection_request', 'connection_accepted', 'cheer_reactions', 'cheer_unstuck', 'db_size')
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
revoke all on function public.send_connection_pushes(timestamptz) from public, anon, authenticated;

-- The nightly tidy. Each delete takes at most `batch` rows per table, so a big backlog clears over a few nights and
-- the app never slows down. Returns how many rows it removed.
create function public.tidy_up(size_limit bigint default 400 * 1024 * 1024, batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  deleted_cutoff constant timestamptz := now() - interval '90 days';
  t text;
  k integer;
  removed integer := 0;
  owner uuid;
  db_bytes bigint;
begin
  -- Server logs: kept only as long as they do their job (SPEC §4 Server logs keep only what they need).
  delete from public.notification_log where id in
    (select id from public.notification_log where sent_at < now() - interval '30 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.reminder_state where id in
    (select id from public.reminder_state where date < current_date - 14 limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.outbound_messages where id in
    (select id from public.outbound_messages where created_at < now() - interval '90 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.assistant_calls where id in
    (select id from public.assistant_calls where created_at < now() - interval '30 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.assistant_actions where id in
    (select id from public.assistant_actions where created_at < now() - interval '90 days' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.connect_code_tries where id in
    (select id from public.connect_code_tries where created_at < now() - interval '1 day' limit batch);
  get diagnostics k = row_count; removed := removed + k;
  delete from public.tv_pair_tries where id in
    (select id from public.tv_pair_tries where created_at < now() - interval '1 day' limit batch);
  get diagnostics k = row_count; removed := removed + k;

  -- Deleted over 90 days ago, in tables no trophy counts, and deleted child rows whose readers already skip them
  -- (never a live log). Step logs go before runs; a deleted run that still has a live step log waits.
  foreach t in array array['inbox', 'post_its', 'item_tags', 'tags', 'people', 'habit_pauses', 'vault_shares',
    'vault_stars', 'paired_devices', 'availability_exceptions', 'availability_rules', 'assistant_grants',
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

  -- Size warning: above the limit, the owner of this copy gets an alert (pushed by send_connection_pushes), at most
  -- once a week (a cleared alert still counts).
  db_bytes := pg_database_size(current_database());
  select o.user_id into owner from public.app_owner o where o.deleted_at is null order by o.created_at limit 1;
  if db_bytes > size_limit and owner is not null and not exists (
    select 1 from public.notifications x
    where x.user_id = owner and x.kind = 'db_size' and x.sent_at > now() - interval '7 days'
  ) then
    perform public.record_notification(owner, 'db_size', null, 'Database almost full',
      format('The database is at %s MB of 500 MB.', round(db_bytes / (1024.0 * 1024.0))), '/', now());
  end if;

  return removed;
end;
$$;
revoke all on function public.tidy_up(bigint, integer) from public, anon, authenticated;

-- 08:45 UTC, about 3:45 am Eastern.
select cron.schedule('my-brain-tidy', '45 8 * * *', 'select public.tidy_up()');
