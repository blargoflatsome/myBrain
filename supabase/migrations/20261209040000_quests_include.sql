-- Sub-tasks step 4 (docs/SPEC.md §5 Random Quest, §9 Go on a Quest, §5 Dashboard Daily Quest): the TV's draw holds only
-- open tasks and sub-tasks with Include in Quests ticked (due today or earlier, or undated), a sub-task with its Parent
-- Task's name. Done on one crosses it off the way the app does: a Parent Task takes its open steps with it. Every
-- account that exists now gets one in-app alert about the new Daily Quest widget (no push; new accounts get none).

create or replace function public.tv_quest_draw(device_key text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
begin
  me := public.tv_owner(device_key);
  return jsonb_build_object(
    'quests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'title', q.title, 'details', q.details, 'energy_level', q.energy_level, 'time_bucket', q.time_bucket,
        'status', q.status, 'last_picked_at', q.last_picked_at, 'times_picked', q.times_picked,
        'completed_at', q.completed_at, 'deleted_at', null))
      from public.quests q
      where q.user_id = me and q.deleted_at is null and q.status in ('open', 'accepted')), '[]'::jsonb),
    -- No notes: the picked task is read in full by tv_draw_task. Today is the TV's own day; a day either side covers
    -- any time zone, and the TV's rules pick the exact ones.
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'due_date', t.due_date, 'priority', t.priority,
        'status', t.status, 'completed_at', t.completed_at, 'cleared_at', t.cleared_at, 'reminder_time', t.reminder_time,
        'source', t.source, 'created_at', t.created_at, 'deleted_at', null,
        'parent_id', t.parent_id, 'include_in_quests', t.include_in_quests,
        'parent_title', (select p.title from public.tasks p where p.id = t.parent_id and p.deleted_at is null)))
      from public.tasks t
      where t.user_id = me and t.deleted_at is null and t.status = 'open' and t.include_in_quests
        and (t.due_date is null or t.due_date <= current_date + 1)), '[]'::jsonb)
  );
end;
$$;

create or replace function public.tv_draw_task(device_key text, task_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
begin
  me := public.tv_owner(device_key);
  return (
    select jsonb_build_object(
      'id', t.id, 'title', t.title, 'notes', t.notes, 'due_date', t.due_date, 'priority', t.priority,
      'status', t.status, 'completed_at', t.completed_at, 'cleared_at', t.cleared_at, 'reminder_time', t.reminder_time,
      'source', t.source, 'created_at', t.created_at, 'deleted_at', null,
      'parent_id', t.parent_id, 'include_in_quests', t.include_in_quests,
      'parent_title', (select p.title from public.tasks p where p.id = t.parent_id and p.deleted_at is null))
    from public.tasks t
    where t.id = task_id and t.user_id = me and t.deleted_at is null and t.status = 'open' and t.include_in_quests
      and (t.due_date is null or t.due_date <= current_date + 1));
end;
$$;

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
      and t.due_date is null;
    get diagnostics changed = row_count;
  end if;
  if changed = 0 then
    raise exception 'TV task not allowed' using errcode = '42501';
  end if;
end;
$$;

-- The one-time alert for accounts that already exist (SPEC §6 In-app alerts; record_notification doesn't push).
do $$
declare
  who uuid;
begin
  for who in select p.user_id from public.profiles p loop
    perform public.record_notification(who, 'new_widget', null, 'A new widget: Daily Quest',
      'Past you picked one thing for each day: a quest, or a task you ticked Include in Quests on. Find it at the bottom of your Dashboard.',
      '/', now());
  end loop;
end;
$$;
