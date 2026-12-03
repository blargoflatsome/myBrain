-- Habit notes (docs/SPEC.md §5 Habits, Forms): formatted notes like a task's, with the same 20,000-character limit
-- (§8 Size limits). Nullable, so code already on main keeps working. The table's RLS covers it.

alter table public.habits
  add column notes text;

alter table public.habits
  add constraint habits_notes_len check (notes is null or length(notes) <= 20000) not valid;
