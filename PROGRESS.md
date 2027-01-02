# Progress

Current state only. Update at the end of every session; move merged work to [docs/PROGRESS_ARCHIVE.md](docs/PROGRESS_ARCHIVE.md). Build order: [SPEC §11](docs/SPEC.md#11-suggested-build-order).
## In progress
- Branch `equal-card-heights`: cards side by side are as tall as the tallest in their row, no migration (DECISIONS 2027-01-01).
- Branch `color-palettes`: Account Settings offers 25 dark Radix palettes and Rainbow, with the current palette as the default. Device-local, no migration (DECISIONS 2027-01-01).
- Branch `unscheduled-shorter`: the phone's Unscheduled list is half as tall and joined to the calendar's bottom edge, no migration (DECISIONS 2026-12-31).
- Branch `calendar-unscheduled`: an Unscheduled list on the Calendar, tasks dragged onto a day and off again, no migration (DECISIONS 2026-12-31).
- Branch `capture-details`: the whole task form in Capture, less common fields in More details; tags on habits and quests there too, no migration (DECISIONS 2026-12-31).
- Branch `full-width`: Use the full width in Account Settings, per device, no migration (DECISIONS 2026-12-31).
- Branch `full-width-layouts`: up to three columns with Use the full width on, and a widest page, no migration (DECISIONS 2026-12-31).
- Branch `ipad-upright` (on top of `unscheduled-shorter`): bottom tabs instead of the side menu under 1024 px with the full width on, no migration (DECISIONS 2026-12-31).
- Branch `claude/contributor-merges`: Serendipisea may merge their own PRs and push their migrations (DECISIONS 2026-12-31).
- Branch `quest-tags`: quests take tags, with the Tags button on the Quests page (DECISIONS 2026-12-31). Migration `20261231010000_quest_tags` is on dev and prod.
- Branch `hide-completed`: Hide completed tasks and Hide checked Vault items in Account Settings, per person and per device, no migration (DECISIONS 2026-12-31).
- Branch `breathe-ratio`: Breathe goes 4 seconds in, 8 out, no migration (DECISIONS 2026-12-31).
- Branch `breath-patterns`: Calm, Box and 4-7-8 in Breathe, remembered per device, no migration (DECISIONS 2026-12-31).
- Branch `added-by-picture`: a picture beside "Added by", lower right of a shared Vault item, no migration (DECISIONS 2026-12-31).
- Branch `calendar-drag`: drag a task or one-time event to another day or time on the calendar, with Undo, no migration (DECISIONS 2026-12-31).
- Branch `series-guests`, on top of `repeat-until`: a repeating event with guests can be dragged, and they keep their answers (DECISIONS 2026-12-31). **Before merging:** `repeat-until` first, then migration `20261231040000_series_guests` to prod (it's on dev).
- Branch `repeat-until`: dragging a repeating event moves it and the ones after it (DECISIONS 2026-12-31). **Before merging:** migrations `20261231020000_event_repeat_until` and `20261231030000_guest_series_end` to prod (they're on dev).
- Branch `trophy-on-cheers`: opening Cheers from a trophy's offer shows the trophy's name, level and what it was for (DECISIONS 2026-12-31).
- Branch `mcp-full-notes`: the connector's `get_item` gives one item's whole notes with their formatting (DECISIONS 2026-12-31).
- Branch `mcp-tools-alphabetical`: the connector lists its tools A to Z by name (DECISIONS 2026-12-31).
- Branch `calendar-more-button`: "+2 more" on the calendar fills its day, and its popup looks like the calendar (DECISIONS 2026-12-31).
- Branch `claude/wonderful-darwin-a156df`: windows, buttons, fields and icons get their look from one place, and lint stops screens restyling them (DECISIONS 2026-12-30). Help pictures may need retaking at merge. Later: the ~30 page cards that draw their own border.
- Branch `claude/test-value-review-51c35a`: 70 browser tests that proved nothing extra are gone, and CI splits the desktop and iPhone runs (DECISIONS 2026-12-31).
- Branch `claude/shared-test-helpers`: repeated test setup moved into shared helpers, and lint fails on big copies in the tests (DECISIONS 2026-12-30).
- Branch `fix/popup-safe-area`: the header, windows and their close ✕ stay below the iPhone's status bar and its blur (DECISIONS 2026-12-30).
- Branch `claude/contributor-rules`: the project's rules live in the repo, with a contributor guide (DECISIONS 2026-12-30).
- Branch `claude/tests-plain-node-8f8db9`: unit tests run in plain Node; only the files that need a page start jsdom (DECISIONS 2026-12-30).
- Branch `claude/every-page-list`: one list of pages behind every whole-app browser check, and a missing route fails a unit test (DECISIONS 2026-12-30).
- Branch `claude/in-memory-test-server-752036`: one in-memory server behind both test fakes, typed seeds, and the sync download tested with the real Supabase client (DECISIONS 2026-12-30).
- Branch `claude/blissful-almeida-5d8075`: lint enforces the wiki's rules (DECISIONS 2026-12-30).
- Branch `sync/false-misses`: a device that is behind no longer records a false missed day; stuck "1 waiting to sync" repairs itself (DECISIONS 2026-12-30).
- Branch `claude/peaceful-shannon-2c4fa8`: due-by deadlines for tasks (SPEC §5 Tasks, Due by). Migration `20261230020000_task_due_by` is on dev; prod gets it at merge. The Tasks and Capture Help pictures need retaking at merge.
- Later step: drop `profiles.appearance` now that main no longer reads it (dark only).
