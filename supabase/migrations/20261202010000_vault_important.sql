-- The Vault: Important items (docs/SPEC.md §5 The Vault, §2 The Important star). A starred item comes first in its
-- bucket and is found with Search's Important filter. In a shared bucket it belongs to the item, like the rating.
-- A constant default adds the column without rewriting the table; the table's RLS already covers it.

alter table public.vault_items
  add column important boolean not null default false;
