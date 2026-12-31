-- SPEC §5 Random Quest, Tags (2026-12-31): quests take tags like tasks, habits, routines and Vault buckets. Only the
-- list of kinds a tag link may name grows; Delete my data and the 90-day clean-up already cover quests' tag links.
alter table public.item_tags drop constraint item_tags_item_type_check;
alter table public.item_tags add constraint item_tags_item_type_check
  check (item_type in ('task', 'habit', 'routine', 'quest', 'vault_bucket')) not valid;
