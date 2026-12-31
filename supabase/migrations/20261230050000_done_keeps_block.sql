-- A blocked step completed with its Parent Task on the TV keeps its block, so reopening brings it back still blocked
-- (SPEC §5 Tasks, Blocked; 2026-12-30, user). Same as the version in 20261230040000 except that line.
create or replace function public.tv_save_draw_task(device_key text, task_id uuid, action text, today date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
  changed int;
begin
  me := public.tv_owner(device_key);
  if action not in ('done', 'today') or today is null or today not between current_date - 1 and current_date + 1 then
    raise exception 'TV task not allowed' using errcode = '22023';
  end if;
  if action = 'done' then
    update public.tasks t set status = 'done', completed_at = now()
    where t.id = task_id and t.user_id = me and t.deleted_at is null and t.status = 'open' and t.include_in_quests
      and not public.task_paused(t.blocked_at, t.parent_id)
      and (t.due_date is null or t.due_date <= today);
    get diagnostics changed = row_count;
    -- A Parent Task takes its open steps with it, marked so reopening it reopens only those (SPEC §5 Sub-tasks).
    if changed > 0 then
      update public.tasks s set status = 'done', completed_at = now(), completed_with_parent = true
      where s.parent_id = task_id and s.user_id = me and s.deleted_at is null and s.status = 'open';
    end if;
  else
    update public.tasks t set due_date = today
    where t.id = task_id and t.user_id = me and t.deleted_at is null and t.status = 'open' and t.include_in_quests
      and not public.task_paused(t.blocked_at, t.parent_id)
      and t.due_date is null;
    get diagnostics changed = row_count;
  end if;
  if changed = 0 then
    raise exception 'TV task not allowed' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.tv_save_draw_task(text, uuid, text, date) from public;
grant execute on function public.tv_save_draw_task(text, uuid, text, date) to anon, authenticated;
