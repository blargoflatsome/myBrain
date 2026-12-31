# Progress

Current state only. Update at the end of every session; move merged work to [docs/PROGRESS_ARCHIVE.md](docs/PROGRESS_ARCHIVE.md). Build order: [SPEC §11](docs/SPEC.md#11-suggested-build-order).
## In progress
- Branch `sync/false-misses`: a device that is behind no longer records a false missed day; stuck "1 waiting to sync" repairs itself (DECISIONS 2026-12-30).
- Branch `claude/peaceful-shannon-2c4fa8`: due-by deadlines for tasks (SPEC §5 Tasks, Due by). Migration `20261230020000_task_due_by` is on dev; prod gets it at merge. The Tasks and Capture Help pictures need retaking at merge.
- Later step: drop `profiles.appearance` now that main no longer reads it (dark only).
