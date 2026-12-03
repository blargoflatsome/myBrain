# Build plan: keeping the database small

Spec: [SPEC §4 Keeping the database small](SPEC.md) (agreed 2026-12-03; DECISIONS 2026-12-03). Built at **medium** effort, in three
stacked steps, each its own branch, merged one at a time (`merge-step` skill, only when the user says). Delete this file
once step 3 merges and its history is in PROGRESS_ARCHIVE.

Read first, each step: CLAUDE.md, CODING_STANDARDS §3 and §9, the `supabase-postgres-best-practices` and `writing-tests`
skills. Every security definer function follows §9 (`set search_path = ''`, revoke from `public, anon, authenticated`
when only cron calls it). Start any changed server function from `npm run db:fn <name>`. Check column names in the
migrations (`grep -n "create table public.<name>" -A20 supabase/migrations/*.sql`) rather than trusting this plan.

## Why three steps, in this order

Prod gets each migration before its code deploys (CODING_STANDARDS §9), so a migration must be safe with the code
already on main:
1. **Step 1** removes only rows nothing on a device counts. Safe with today's code.
2. **Step 2** adds the tally, the device rules that read it, and the folding function, but **doesn't schedule** the
   folding of trophy-counted tables. With old code on main, nothing has been removed yet, so nothing can miscount.
3. **Step 3** switches the folding on (step 2's device code is on main by then) and adds inactive accounts.

---

## Step 1: the nightly tidy and server logs (branch `tidy-up`)

**Migration `20261204010000_tidy_up.sql`**
- `app_owner`: the standard columns (`id, user_id, created_at, updated_at, deleted_at`), unique `user_id`, RLS on with
  **no policies** (server-only). A comment: set by hand, `insert into public.app_owner (user_id) values ('…')`.
- `public.tidy_up(size_limit bigint default 400 * 1024 * 1024)`, security definer, revoked from everyone, scheduled
  `select cron.schedule('my-brain-tidy', '45 8 * * *', 'select public.tidy_up()')` (08:45 UTC, about 3:45 am Eastern).
  Each delete is limited to 5,000 rows per table per run (`delete … where id in (select id … limit 5000)`), so a big
  backlog clears over a few nights.
- What it removes (check each table's real column names):
  - Logs: `notification_log` older than 30 days; `reminder_state` whose day is more than 14 days ago; `outbound_messages`
    older than 90 days; `assistant_calls` older than 30 days; `assistant_actions` older than 90 days;
    `connect_code_tries` and `tv_pair_tries` older than 1 day.
  - Soft-deleted over 90 days ago, tables no trophy counts: `inbox`, `post_its`, `tags`, `item_tags`, `people`,
    `habit_pauses`, `vault_shares`, `vault_stars`, `paired_devices`, `availability_rules`, `availability_exceptions`,
    `assistant_grants` (its `assistant_actions` first, if the foreign key doesn't cascade).
  - Soft-deleted **child** rows over 90 days ago whose readers skip deleted ones already (`live()` in
    `src/trophies/rules.ts`): `habit_logs`, `quest_logs`, `routine_runs`, `routine_step_logs`. Only the rows that are
    themselves deleted; never a live log.
- Size warning: if `pg_database_size(current_database()) > size_limit` and the owner has no `db_size` alert from the
  last 7 days, insert a `notifications` row for the `app_owner` user (kind `db_size`, title "Database almost full",
  text "The database is at 412 MB of 500 MB.", link `/`; the numbers filled in) and push it the way connection pushes
  are pushed (read `send_connection_pushes` and reuse its path; don't write a new push sender).

**Tests**
- `src/tests/db/tidy_up.sql` (runs in `npm run test:db`, rolls back): seed one old and one recent row in each table
  above, plus a live old row; run `tidy_up()`; assert old deleted rows are gone, recent ones and live ones stay, and
  `journal_entries` is untouched. The size warning: run `tidy_up(1)` (tiny limit) with an owner set and assert one
  alert; run it again and assert still one (once a week).
- `rls_security.sql` already checks that security definer functions are revoked; make sure `tidy_up` is covered.

**Spec:** mark "Server logs keep only what they need" and "Size warning" as built.

---

## Step 2: the lifetime tally (branch `lifetime-tally`, on top of `tidy-up`)

### Database: migration `20261205010000_lifetime_tally.sql`
- `lifetime_tally`: standard columns, unique `user_id`, RLS: `select` for the owner only (`to authenticated using
  ((select auth.uid()) = user_id)`), no insert, update or delete policies. The `updated_at` trigger like other tables.
  Add it to the Realtime publication if the synced tables are in it (check how `badges` is set up).
  Columns, all `integer not null default 0` unless noted: `tasks_created`, `tasks_completed`, `habits_created`,
  `habit_checkins`, `routines_finished`, `quests_finished`, `quest_energies text[] not null default '{}'`,
  `vault_items`, `vault_buckets`, `adulting_cancelled_months text[] not null default '{}'`, `best_habit_streak`, `best_routine_streak`, `deleted_before timestamptz`,
  `finished_before timestamptz`.
- `routines.best_streak integer` (nullable). Habits already have `best_streak`.
- `public.tidy_trophy_rows(deleted_cutoff timestamptz default now() - interval '90 days', finished_cutoff timestamptz
  default now() - interval '1 year')`: security definer, revoked from everyone, **not called by `tidy_up` yet**.
  Each part is one statement, `with gone as (delete … returning …) insert into lifetime_tally … on conflict (user_id)
  do update set x = lifetime_tally.x + excluded.x`, so a row is counted in the same statement that removes it. Fold
  children before deleting their parent (check each foreign key's `on delete`).

**What each removal adds.** This must match what `trophyValues` (`src/trophies/rules.ts`) counts today, rule by rule;
read the rule before writing each part.

| Removed | Adds to the tally | Also removes |
| --- | --- | --- |
| A task deleted before the cutoff | `tasks_created` +1 (`tasks_created` counts deleted tasks; `tasks_completed` counts live ones only) | its `item_tags` |
| A live done task, `completed_at` before `finished_cutoff` | `tasks_created` +1, `tasks_completed` +1 | its `item_tags` |
| A live cancelled task, `updated_at` before `finished_cutoff` | `tasks_created` +1 | its `item_tags` |
| A deleted Vault item | `vault_items` +1 (check whose items the rule counts: the row's `user_id` or `added_by`, and fold to the same person) | |
| A deleted Vault bucket | `vault_buckets` +1 if the Organized rule counts deleted buckets; its items each as a deleted item | its items, shares, stars, `item_tags` |
| A deleted quest | each live `quest_log` of it: `quests_finished` +1, and its energy added to `quest_energies` (no duplicates) | its logs |
| A deleted habit | `habits_created` +1; its live completed logs: `habit_checkins` +n; `best_habit_streak` = greatest(current, `habits.best_streak`) | its logs, `item_tags` |
| A deleted routine | its live finished runs: `routines_finished` +n; `best_routine_streak` = greatest(current, `routines.best_streak`) | steps, runs, step logs, `item_tags` |
| A deleted event that **isn't** cancelled | nothing (the rule ignores it) | its invites, `invite_recipients` |
| A deleted **cancelled** event | its month (`YYYY-MM` of its start) added to `adulting_cancelled_months` (no duplicates) of everyone the Adulting rule would have counted it for: the host, and each invitee whose Yes counted (read the rule) | its invites, `invite_recipients` |

- Never removed: steps removed from a live routine, anything in `journal_entries`, `badges`,
  `activity_log`, `cheer_tally`, `profiles`.
- **Cutoffs:** after the deletes, set a person's `deleted_before = deleted_cutoff` and `finished_before =
  finished_cutoff` (creating their tally row if needed) **only when none of their rows older than the cutoff remain**
  (a batch limit may leave some for the next night). Devices rely on this: anything before the cutoffs has been counted.

### Device
- `src/sync/types.ts`: `LifetimeTallyRow`; add `'lifetime_tally'` to `SYNC_TABLES`. `src/sync/db.ts`: a new schema
  version with `lifetime_tally: 'id, updated_at'` (and its upgrade test in `db-upgrade.test.ts`). No action ever writes
  it.
- **`src/sync/tally.ts`** (new, pure): `countedByTally(table, row, tally, parentsCounted)` says whether a row on this
  device is already in the tally: deleted before `deleted_before`, a done or cancelled task finished before
  `finished_before`, or the child (log, run, step log, invite) of a parent that is. One function, used by both the
  trophy rules and the device tidy, so they can never disagree.
- **`src/trophies/rules.ts`**: `TrophyHistory` gains `tally: LifetimeTallyRow | null`. `trophyValues` first drops the
  rows `countedByTally` says the tally holds, then adds the tally: each total plus its column; `every_energy` from the
  union of the energies; `habit_streak` = max of the tally's best, live habits' `bestHabitStreak`, and deleted habits
  still here (their `best_streak`); Adulting treats the tally's `adulting_cancelled_months` as months with a cancelled event; `routine_streak` the same with a new exported `bestRoutineStreak(routine, runs,
  today)` (pull it out of the existing inline code). Export `bestHabitStreak`. `src/trophies/actions.ts` reads
  `lifetime_tally` with the other tables.
- **Deleting a habit or routine records its best streak:** `habitGone(habit, logs, today)` in
  `src/habits/changes.ts` and `routineGone(routine, runs, today)` in a new `src/routines/changes.ts` return the row
  to save with `deleted_at` and `best_streak` (from the trophy functions). Use them in `deleteHabit` and
  `deleteRoutine` (save the returned row instead of `engine.remove`) and in the connector's `deleteItem`
  (`src/assistant/connector/changes.ts`) for `habit` and `routine`, so both paths agree (CODING_STANDARDS §3, the
  whole of a change).
- **Device tidy** (`purgeDeleted` in `src/sync/engine.ts`): after the existing 30-day purge, remove rows
  `countedByTally` says are counted, unless a change to them is queued. Only when the tally row has downloaded.
- **Full download after 80 days:** keep `lastPullAt` (device time) in `meta`, set after every successful pull. When
  it's more than 80 days old, pull every table from the start (`since = null`) and remove local rows the server didn't
  send, unless a change to them is queued; then carry on as usual. Mock the clock in its test.

### Tests (named after the spec rule)
- `src/tests/db/lifetime_tally.sql`: each table row above folds exactly once and the row is gone; live rows,
  journal entries and a live routine's removed step stay; a removed cancelled event's month still rules Adulting out; cutoffs move only when nothing older is
  left (seed more than the batch limit, or pass a small limit for the test); another person can't read my tally and I
  can't write mine.
- `src/tests/unit/trophies/trophies.test.ts`: a total keeps its value when rows move into the tally; a row both on
  the device and before the cutoffs counts once; a deleted habit's best streak keeps Habit streak, before and after
  removal; the same for a routine.
- `src/tests/unit/sync/engine.test.ts`: the device tidy removes counted rows but keeps queued ones; a device that
  hasn't pulled for 80 days downloads everything and drops rows the server no longer has.
- `src/tests/unit/habits` / `routines`: `habitGone` and `routineGone` record the trophy rule's best streak.
- Connector tests: deleting a habit or routine from Claude records its best streak too.
- `src/tests/e2e/support/fakeSupabase.ts`: serve `lifetime_tally` as a table the device can read but not write.

**Spec:** mark "Trophies stay right", "Deleted habits and routines" and "Devices match the server" as built (the
folding is switched on in step 3).

---

## Step 3: inactive accounts, and switching the folding on (branch `inactive-accounts`, on top of `lifetime-tally`)

### Database: migration `20261206010000_inactive_accounts.sql`
- `profiles.last_active_at timestamptz not null default now()` and `profiles.inactive_warned_at timestamptz`.
  Existing accounts start counting from the migration (the default). Make sure people can't set these themselves
  (check the profile update policy and column grants; add a trigger or column privileges if they could).
- `public.mark_active(uid uuid)` (internal, revoked): sets `last_active_at = now()` when it's over an hour old; if
  `inactive_warned_at` is set, clears it and soft-deletes the `inactive_warning` alert.
- `public.note_active()` for `authenticated`: `mark_active(auth.uid())`.
- `tv_snapshot` (start from `npm run db:fn tv_snapshot`) calls `mark_active` for the TV's owner.
- **Account deletion shared:** move the body of `delete_my_account()` (from `npm run db:fn delete_my_account`) into
  `public.delete_account_of(uid uuid)` (revoked); `delete_my_account()` calls it with `auth.uid()`. Behaviour unchanged
  (`rls_account.sql` must still pass).
- `tidy_up()` gains, in this order:
  1. `perform public.tidy_trophy_rows();` (the switch-on).
  2. **Warn:** profiles with `last_active_at < now() - interval '18 months'` and no `inactive_warned_at`: insert an
     alert (kind `inactive_warning`, title "Still using My Brain?", text "Past you hasn't been here in 18 months. Open
     My Brain in the next 30 days to keep your account, or it will be deleted.", link `/`), push it the same way as
     step 1's size warning, and set `inactive_warned_at = now()`.
  3. **Delete:** profiles with `inactive_warned_at < now() - interval '30 days'` and `last_active_at <
     inactive_warned_at`: `delete_account_of(user_id)`, at most 50 a night.
- `expire_notifications()` (from `npm run db:fn expire_notifications`) skips kind `inactive_warning`.

### Device and connector
- Mark activity: when the app starts and when it comes back (`src/sync/triggers.ts`, next to the catch-up sync),
  call `note_active` through `serverCall`, at most once an hour (remember the last time with `readKey`/`writeKey` in
  `src/ui/storage.ts`); offline or failing, skip quietly (no message: this is housekeeping). A small function in
  `src/session/` or `src/server/`, not in a screen.
- Assistant connector: call `note_active` with the person's token on each request (it's cheap: the server writes at
  most hourly). Find where the connector's request handler gets the person's client (`src/assistant/connector/server.ts`
  or `netlify/functions/mcp.mts`).
- `src/tests/e2e/support/fakeSupabase.ts`: allow `note_active` (its `rpcProblem` refuses unknown calls).
- **Account page:** under the Delete My Account button in `src/account/AccountView.vue`, one line of plain grey
  small text, `messages.account.inactiveDeletion` = "Inactive accounts get automatically deleted after 18 months"
  (the user's words, exactly; in `src/messages.ts`). Not in Help.

### Tests
- `src/tests/db/inactive_accounts.sql`: no alert before 18 months; one alert at 18 months, and not twice; using the
  account (`note_active`) clears the warning and its alert; deleted 30 days after the alert only if still unused;
  the deletion removes the same things as Delete My Account; people can't change `last_active_at` or
  `inactive_warned_at` themselves; `tidy_up` now folds trophy rows (one seeded old deleted task ends up in the tally).
- Unit: `note_active` is called once per hour at most, across starts and comebacks (mocked clock).
- `src/tests/e2e/account/account-page.spec.ts`: the line shows under Delete My Account.

**Spec:** mark the whole section built; drop "not built yet" and the plan link.

---

## After each step
`npm run test:quick`; `npx supabase db push --remote --yes` and `npm run test:db` on dev; `/code-review low` on the
step's own diff (`git diff <branch below>...<branch>`); update PROGRESS.md. Merge only when the user says.
