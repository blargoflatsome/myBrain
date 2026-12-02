-- From the Vault and Tidy up (docs/SPEC.md §5 Dashboard, Orphans): when an item was last kept, so it doesn't come back
-- for a while. In a shared bucket it belongs to the item, so keeping it counts for everyone. The table's RLS covers it.

alter table public.vault_items
  add column resurfaced_at timestamptz;
