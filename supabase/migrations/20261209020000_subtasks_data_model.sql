-- SPEC §5 Tasks, Sub-tasks (2026-12-09, step 1 of 5): the data model and the one-level rules. Only adds: every existing
-- task stays a standalone task, with Include in Quests off. Nothing reads the new columns yet (screens are steps 2-5).
--
-- Where the rules live: the database refuses what must never be stored (a sub-task of a sub-task, a 21st step, a parent
-- of someone else's). What a change also writes (a parent's delete, cancel, complete and reopen carrying its steps with
-- it) lives in the app's change module (src/tasks/changes.ts, CODING_STANDARDS §3), shared with the assistant connector,
-- so Undo can put all of it back.

alter table public.tasks
  -- on delete set null: the nightly tidy removes old rows in batches and counts each one in the lifetime tally, so it must
  -- never take a step it hasn't counted along with its parent. A step left behind is a deleted or finished task by then.
  add column parent_id uuid references public.tasks (id) on delete set null,
  add column sort_order integer not null default 0,
  add column include_in_quests boolean not null default false,
  add column completed_with_parent boolean not null default false,
  add constraint tasks_not_own_parent check (parent_id is null or parent_id <> id);

create index tasks_parent_idx on public.tasks (parent_id) where parent_id is not null;

-- The rules, checked when a row becomes a sub-task or a deleted sub-task comes back. Rows that are only deleted, done or
-- cancelled are never refused for their parent's state, so changes made offline in any order always upload.
create function public.check_subtask_rules() returns trigger language plpgsql set search_path = '' as $$
declare
  parent public.tasks%rowtype;
  steps integer;
begin
  if new.parent_id is null or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.parent_id is not distinct from new.parent_id and old.deleted_at is null then return new; end if;

  select * into parent from public.tasks where id = new.parent_id for update;
  if not found or parent.user_id <> new.user_id then
    raise exception 'A sub-task needs a parent task of mine' using errcode = '23503';
  end if;
  if parent.parent_id is not null then
    raise exception 'A sub-task can not have sub-tasks' using errcode = '23514';
  end if;
  if exists (select 1 from public.tasks c where c.parent_id = new.id and c.deleted_at is null) then
    raise exception 'A task with sub-tasks can not become a sub-task' using errcode = '23514';
  end if;
  -- A new open step needs a live parent; a step that is already done or cancelled may arrive after its parent.
  if new.status = 'open' and (tg_op = 'INSERT' or old.parent_id is distinct from new.parent_id)
     and (parent.deleted_at is not null or parent.status = 'cancelled') then
    raise exception 'A deleted or cancelled task can not take sub-tasks' using errcode = '23514';
  end if;
  select count(*) into steps from public.tasks s
  where s.parent_id = new.parent_id and s.deleted_at is null and s.id <> new.id;
  if steps >= 20 then
    raise exception 'A task can have at most 20 sub-tasks' using errcode = 'P0429';
  end if;
  return new;
end;
$$;
revoke all on function public.check_subtask_rules() from public, anon, authenticated;
create trigger tasks_subtask_rules before insert or update on public.tasks
  for each row execute function public.check_subtask_rules();

-- SPEC §5 Dashboard, Daily Quest: the day's pick, one per person per day, so every device shows the same one. `kind`
-- says which table `item_id` is in; there is no foreign key because it can be a quest, a task or a sub-task.
create table public.daily_quests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The day, in my time zone.
  date date not null,
  kind text not null check (kind in ('quest', 'task', 'sub_task')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, date)
);
create trigger daily_quests_set_updated_at before insert or update on public.daily_quests
  for each row execute function public.set_updated_at();
alter table public.daily_quests enable row level security;
create policy "daily_quests: owner can read" on public.daily_quests for select to authenticated
  using (user_id = (select auth.uid()));
create policy "daily_quests: owner can insert" on public.daily_quests for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "daily_quests: owner can update" on public.daily_quests for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.daily_quests from anon;
create index daily_quests_user_updated_idx on public.daily_quests (user_id, updated_at);
alter publication supabase_realtime add table public.daily_quests;

-- Delete my data: the Tasks part also removes the day's pick when it is a task or sub-task, the Quests part when it is
-- a quest (sub-tasks go with their parents: the same statement removes both).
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
