-- Break it down (docs/SPEC.md §5 Tasks): a routine made from a task remembers which one, so each links to the other.
-- No foreign key: the routine can reach the server before a task saved offline does, and a deleted task (soft
-- deleted) only ends the link on the device. The table's RLS already covers the column.

alter table public.routines
  add column task_id uuid;
