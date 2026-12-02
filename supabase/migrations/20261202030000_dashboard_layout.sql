-- Dashboard widgets (docs/SPEC.md §5 Dashboard): the order of my Dashboard's parts and which are hidden, so the
-- layout follows me to my other devices. Null means the usual layout. The profiles table's RLS already covers it.
-- A size limit keeps one row from growing without bound (CODING_STANDARDS §8).

alter table public.profiles
  add column dashboard_layout jsonb;

alter table public.profiles
  add constraint profiles_dashboard_layout_size check (dashboard_layout is null or pg_column_size(dashboard_layout) <= 4096) not valid;
