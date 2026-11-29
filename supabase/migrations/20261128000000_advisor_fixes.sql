-- Supabase advisor fixes (2026-11-28). First run by hand on prod from the SQL editor, so every statement is safe to
-- run again.

-- Security: trigger functions are never called as server functions. EXECUTE is checked only when a trigger is
-- created, so the triggers keep firing.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.end_vault_shares() from public, anon, authenticated;
revoke execute on function public.journal_entries_require_encrypted() from public, anon, authenticated;
revoke execute on function public.vault_item_owner() from public, anon, authenticated;

-- Performance: one permissive policy per table, role and action. Permissive policies already OR together, so who
-- can see or change what is unchanged; Postgres just checks one policy instead of two.
drop policy if exists "event_invites: host can read" on public.event_invites;
drop policy if exists "event_invites: invitee can read own" on public.event_invites;
drop policy if exists "event_invites: host or invitee can read" on public.event_invites;
create policy "event_invites: host or invitee can read" on public.event_invites for select to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.invite_recipients r
                    where r.invite_id = event_invites.id and r.user_id = (select auth.uid())));

drop policy if exists "events: owner can read" on public.events;
drop policy if exists "events: invitee can read" on public.events;
drop policy if exists "events: owner or invitee can read" on public.events;
create policy "events: owner or invitee can read" on public.events for select to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.event_invites i join public.invite_recipients r on r.invite_id = i.id
                    where i.event_id = events.id and r.user_id = (select auth.uid()) and i.deleted_at is null));

drop policy if exists "vault_buckets: owner can read" on public.vault_buckets;
drop policy if exists "vault_buckets: member can read" on public.vault_buckets;
drop policy if exists "vault_buckets: owner or member can read" on public.vault_buckets;
create policy "vault_buckets: owner or member can read" on public.vault_buckets for select to authenticated
  using (user_id = (select auth.uid()) or public.is_vault_member(id));

drop policy if exists "vault_items: owner can read" on public.vault_items;
drop policy if exists "vault_items: member can read" on public.vault_items;
drop policy if exists "vault_items: owner or member can read" on public.vault_items;
create policy "vault_items: owner or member can read" on public.vault_items for select to authenticated
  using (user_id = (select auth.uid()) or public.is_vault_member(bucket_id));

drop policy if exists "vault_items: owner can insert" on public.vault_items;
drop policy if exists "vault_items: member can insert" on public.vault_items;
drop policy if exists "vault_items: owner or member can insert" on public.vault_items;
create policy "vault_items: owner or member can insert" on public.vault_items for insert to authenticated
  with check (user_id = (select auth.uid()) or public.is_vault_member(bucket_id));

drop policy if exists "vault_items: owner can update" on public.vault_items;
drop policy if exists "vault_items: member can update" on public.vault_items;
drop policy if exists "vault_items: owner or member can update" on public.vault_items;
create policy "vault_items: owner or member can update" on public.vault_items for update to authenticated
  using (user_id = (select auth.uid()) or public.is_vault_member(bucket_id))
  with check (user_id = (select auth.uid()) or public.is_vault_member(bucket_id));

-- Performance: index the composite foreign keys to a parent's (id, user_id), so deleting a parent doesn't scan.
create index if not exists event_invites_event_id_user_id_idx on public.event_invites (event_id, user_id);
create index if not exists habit_logs_habit_id_user_id_idx on public.habit_logs (habit_id, user_id);
create index if not exists item_tags_tag_id_user_id_idx on public.item_tags (tag_id, user_id);
create index if not exists quest_logs_quest_id_user_id_idx on public.quest_logs (quest_id, user_id);
create index if not exists routine_runs_routine_id_user_id_idx on public.routine_runs (routine_id, user_id);
create index if not exists routine_step_logs_run_id_user_id_idx on public.routine_step_logs (run_id, user_id);
create index if not exists routine_step_logs_step_id_user_id_idx on public.routine_step_logs (step_id, user_id);
create index if not exists routine_steps_habit_id_user_id_idx on public.routine_steps (habit_id, user_id);
create index if not exists routine_steps_routine_id_user_id_idx on public.routine_steps (routine_id, user_id);
create index if not exists vault_items_bucket_id_user_id_idx on public.vault_items (bucket_id, user_id);
