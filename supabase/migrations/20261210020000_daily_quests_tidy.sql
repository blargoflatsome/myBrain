-- SPEC §5 Dashboard, Daily Quest (decided 2026-12-10, user): the day's pick is kept 7 days, then the nightly tidy
-- removes it. Only the daily_quests delete in tidy_logs() is new; devices drop their own copies the same way.
create or replace function public.tidy_logs(batch integer default 5000)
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
  delete from public.daily_quests where id in
    (select id from public.daily_quests where date < current_date - 7 limit batch);
  get diagnostics k = row_count; removed := removed + k;
  return removed;
end;
$$;
revoke all on function public.tidy_logs(integer) from public, anon, authenticated;
