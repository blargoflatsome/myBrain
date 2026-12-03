-- The nightly tidy in parts (SPEC §4 Keeping the database small): tidy_up() only runs them in order, so a later change
-- replaces just the part it touches. Behaviour unchanged. One part failing still stops the whole night's run (it shows
-- in the cron history, and the trophy fold never half-runs).

-- Server logs: kept only as long as they do their job (SPEC §4 Server logs keep only what they need).
create function public.tidy_logs(batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  k integer;
  removed integer := 0;
begin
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
  return removed;
end;
$$;
revoke all on function public.tidy_logs(integer) from public, anon, authenticated;

-- Deleted over 90 days ago, in tables no trophy counts, and deleted child rows whose readers already skip them (never
-- a live log). Step logs go before runs; a deleted run that still has a live step log waits.
create function public.tidy_deleted(batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  deleted_cutoff constant timestamptz := now() - interval '90 days';
  t text;
  k integer;
  removed integer := 0;
begin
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
  return removed;
end;
$$;
revoke all on function public.tidy_deleted(integer) from public, anon, authenticated;

-- Size warning: above the limit, the owner of this copy gets an alert (pushed by send_connection_pushes), at most once
-- a week (a cleared alert still counts).
create function public.warn_db_size(size_limit bigint default 400 * 1024 * 1024)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  db_bytes bigint := pg_database_size(current_database());
begin
  select o.user_id into owner from public.app_owner o where o.deleted_at is null order by o.created_at limit 1;
  if db_bytes > size_limit and owner is not null and not exists (
    select 1 from public.notifications x
    where x.user_id = owner and x.kind = 'db_size' and x.sent_at > now() - interval '7 days'
  ) then
    perform public.record_notification(owner, 'db_size', null, 'Database almost full',
      format('The database is at %s MB of 500 MB.', round(db_bytes / (1024.0 * 1024.0))), '/', now());
  end if;
end;
$$;
revoke all on function public.warn_db_size(bigint) from public, anon, authenticated;

-- Inactive accounts: unused for 18 months gets one alert (pushed by send_connection_pushes), and still unused 30 days
-- after it, the account is deleted like Delete My Account (50 a night at most).
create function public.tidy_inactive_accounts(batch integer default 5000)
returns void language plpgsql security definer set search_path = '' as $$
declare
  quiet uuid;
begin
  for quiet in
    select p.user_id from public.profiles p
    where p.last_active_at < now() - interval '18 months' and p.inactive_warned_at is null
    limit batch
  loop
    perform public.record_notification(quiet, 'inactive_warning', null, 'Still using My Brain?',
      'Past you hasn''t been here in 18 months. Open My Brain in the next 30 days to keep your account, or it will be deleted.',
      '/', now());
    update public.profiles set inactive_warned_at = now() where user_id = quiet;
  end loop;
  for quiet in
    select p.user_id from public.profiles p
    where p.inactive_warned_at < now() - interval '30 days' and p.last_active_at < p.inactive_warned_at
    limit 50
  loop
    perform public.delete_account_of(quiet);
  end loop;
end;
$$;
revoke all on function public.tidy_inactive_accounts(integer) from public, anon, authenticated;

-- The nightly tidy: each part in order. Returns how many log and deleted rows it removed.
create or replace function public.tidy_up(size_limit bigint default 400 * 1024 * 1024, batch integer default 5000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  removed integer;
begin
  -- Rows trophies count go into the lifetime tally in the same statement that removes them.
  perform public.tidy_trophy_rows(batch => batch);
  removed := public.tidy_logs(batch) + public.tidy_deleted(batch);
  perform public.warn_db_size(size_limit);
  perform public.tidy_inactive_accounts(batch);
  return removed;
end;
$$;
revoke all on function public.tidy_up(bigint, integer) from public, anon, authenticated;
