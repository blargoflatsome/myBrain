# Progress archive

Older history moved out of `PROGRESS.md` on 2026-11-10 to keep session start-up reading small. Read only when you need the history of a past step.

Newest first from here on, up to the next "Step 1" heading; below that, oldest first.

## Blocked tasks (merged 2026-12, PR #157, branch `claude/blocked-tasks`)
- Any open task or step can be marked blocked with a reason; it pauses and waits in the Blocked tab (SPEC §5 Tasks, Blocked; DECISIONS 2026-12-30). Migrations `20261230040000` and `20261230050000`, on dev and prod.
- **Merge:** medium review (one bug: closing the task window after a failed save still blocked or unblocked the task). No Help picture changed: the tab shows only while something is blocked. Not tried on a real phone or TV.

## Comments on shared Vault items (merged 2026-12-30, branch `vault/comments`)
- Comments, one level of replies, likes, bell alerts and pushes on items in shared buckets; Google pictures; a Comments fold-out in the item's edit window (SPEC §5 The Vault, Comments; DECISIONS 2026-12-30). Migration `20261230010000`.
- **Merge:** the review's fixes: a deleted comment's last reply keeps its Undo when deleted; the sync queue tries refused rows again once something else has uploaded, so a reply sent before its comment still arrives. Home page Vault picture retaken. No push was tried on a real phone.

## Steps tick off on the Parent Task page (merged 2026-12, PR #148, branch `tasks/step-check-off`)
- Steps tick off on the Parent Task page; a step's Complete goes back to the parent (DECISIONS 2026-12-12).

## Context trim, dark only, shared button, Tasks review (merged 2026-12-10, one PR from `tasks-review`)
- **Stack:** `context-trim` → `dark-only` (light theme and Appearance setting removed, SPEC §3) → `shared-button` (every button is `AppButton`: kinds, spinner after 0.3 s, double-press guard, app-wide disabled look, lint rule) → `tasks-review` (Steps list in the task editor, step page autosave, Prev / Complete / Next fit at 320 px, phone Clear on date and time fields). DECISIONS 2026-12-10.
- **Merge:** medium review (two nits: phone Clear now tells a refused field it changed; link-style AppButton ignoring `disabled` left, nothing uses it); Help pictures retaken for Tasks, Priority, Routines, Focus and Your data; `test:quick` (498 browser tests) and `test:db` (49 files) passed; prod already had the 7 migrations.

## Data cleanup stack, Help topics menu, Connect Claude, assistant connector, routines any time, TV feedback, TV app (merged by 2026-12-10; moved from PROGRESS.md as written)
- **Keeping the database small, branch `data-cleanup` (spec and plan only, agreed 2026-12-03):** SPEC §4 Keeping the database small (nightly tidy, lifetime tally for trophies, server log limits, inactive accounts after 18 months, size warning). Build in three stacked steps at medium effort from `docs/DATA_CLEANUP_PLAN.md`. After merging: set `app_owner` by hand on dev and prod.
  - **Step 1 built, branch `tidy-up` (on `data-cleanup`; migration on dev, not prod):** `tidy_up()` nightly at 08:45 UTC removes old server logs and rows deleted over 90 days ago in tables no trophy counts (5,000 rows per table a night), and sends `app_owner` a "Database almost full" alert above 400 MB, at most weekly, pushed by `send_connection_pushes`. Check: `src/tests/db/tidy_up.sql`.
  - **Step 2 built, branch `lifetime-tally` (on `tidy-up`; migration on dev, not prod):** `lifetime_tally` table (synced, read-only on devices), `routines.best_streak`, and `tidy_trophy_rows()` (not scheduled until step 3). Trophies leave out rows the tally holds and add the tally (`src/sync/tally.ts`, shared with the device tidy); deleting a habit or routine (app and Claude) records its best streak; the device drops tallied rows after a sync and downloads everything after 80 days away. Beyond the plan: an invitation the invitee dropped out of keeps its month ruled out for Adulting too; a habit's routine steps lose the habit link before it's removed (the cascade would have taken a live routine's history). 
  - **Step 3 built, branch `inactive-accounts` (on `lifetime-tally`; migration on dev, not prod):** `tidy_up()` now runs `tidy_trophy_rows()` first, then warns accounts unused for 18 months (alert `inactive_warning`, pushed, kept past 7 days) and deletes them 30 days later if still unused (`delete_account_of`, shared with Delete My Account; 50 a night). `profiles.last_active_at` / `inactive_warned_at`, which people can't set (trigger); `note_active()` from the app (start and comeback, hourly, `src/session/activity.ts`), the TV (`tv_snapshot`) and the connector. Account page line under Delete My Account. Check: `src/tests/db/inactive_accounts.sql`. Not added: a browser test that the Account line shows (a wording test, which the testing rules rule out). Review fixes (high-effort branch review): invitee Yes on a host-deleted event stops counting, old deleted habits' best_streak reset to 0, items in someone else's deleted bucket count once (migration `20261206020000_tally_review_fixes`, on dev). 
  - **Architecture review, branch `tidy-architecture` (on `inactive-accounts`; migrations on dev, not prod):** shared tally contract (`src/tests/support/tallyCases.json`, checked by `tallyContract.test.ts` and `tally_contract.sql`); `tidy_up` split into parts (`20261206030000_tidy_parts`); `countedHistory` owns which rows count; `habitGone`/`routineGone` return every row a delete saves. The contract caught Quests in one month dropping: the tally now keeps quests finished per month (`quest_months`, `20261206040000_tally_quest_months`). Ultrareview (2026-12-03) fixes: a delete never waits on or fails from the history download (keeps its best streak if it can't fetch), downloads page by (updated_at, id), a full download keeps only rows written here while it ran and other pulls wait for it, the startup purge skips unchanged cutoffs, an invitee's cutoff waits for a host's deleted event (`20261206050000_tally_invitee_cutoff`, on dev). Dropped as rollout-only: the one-time full download for devices without `lastPullAt`, and old app bundles deleting habits after the migration (reload every device after deploying). One PR to main for all the stacked branches; next: merge when you say.
- **Help topic links stay in view, PR #130, set to merge:** a sticky side menu on the right from 1024 px with the topic in view marked, and below that a pinned Topics button opening the list in a window; "Back to topics" links gone (SPEC §5 Home page and Help, DECISIONS 2026-12-02). No Help pictures change.
- **Connect Claude, PR #129, set to merge (SPEC §10 How anyone connects their own Claude):** Account › Connected assistants has a Connect Claude fold-out with the connector address and Claude's client id to copy (from `VITE_CLAUDE_CLIENT_ID`, public; unset hides it); Help points there; README step 9 explains setup for people cloning the project. To do: set `VITE_CLAUDE_CLIENT_ID` on Netlify (prod's id for production, dev's for Deploy Previews). Seen once: `celebrations.spec.ts` (back to the Routines page) failed in the full quick run but passed alone; look into it if it comes back.
- **Assistant connector (SPEC §10), PR #128 (steps 1–4, set to merge once CI passes; migrations on prod 2026-12-03):** /mcp sign-in through Supabase's OAuth server, consent page, Connected assistants with What it changed, reading, capture and updating tools, call limits and the action log; habit and Orphans changes shared with the app (`src/habits/changes.ts`, `orphanGone`). Tested end to end from Claude on Deploy Preview 128. Merge review fixes: the connector reads every row a page at a time (Supabase hands back 1,000 at most), function wording in messages.ts. Help topic Use My Brain from Claude and a home page line. Before prod use: turn on Supabase Auth › OAuth Server on prod (authorization path `/oauth/consent`, dynamic registration off, asymmetric JWT keys) and register Claude there (public client, redirect `https://claude.ai/api/mcp/auth_callback`). Open: which fields `update_item` changes (DECISIONS 2026-12-02). Next from the architecture review: tasks and other kinds through change modules, one lookup for names (two open tasks of one name pick one at random), one definition per tool.
- **Routines run any time, branch `routines-anytime` (on top of `tv-feedback`; not merged):** any routine with steps can start any day (an off-day run leaves its stats and streak alone), a finished one offers Start again (the day counts once), scheduled routines are listed first, and today's unfinished scheduled routines show in the TV's Your Day (SPEC §5 Routines, DECISIONS 2026-11-26).
- **TV feedback, branch `tv-feedback` (not merged, no PR yet):** the dashboard fits one screen at 1920×1080 (Your Day above Routines on the right, Go on a Quest and Focus timer side by side under them); Your Day lists what's left of today, titles only: events, open tasks, habits due today, each leaving once passed or done, then "You did good today, get some rest"; the clocks are 12-hour with a small am/pm. Reviewed (`/code-review medium`): fixed a missed or paused habit making the day "all done", and row kinds told by colour alone. Also fixed (QA on the TV): Completed on a routine step failed ("can't reach My Brain") because the TV sent a parameter the server function doesn't take; the browser tests' stand-in server now refuses any call the real one would (`rpcProblem` in `fakeSupabase.ts`). To check on the TV: it fits (the one-screen layout needs a page of at least 1800×1000; check the TV's size if it still scrolls) and the calendar stretches to the bottom.
- **TV app (SPEC §9):** merged in PR #115 (all six steps; migrations on prod 2026-11-26). Left: install the launcher on the TV (`tv-launcher/README.md`) and check there that the frame isn't refused, pairing survives a restart, the night screen stays on overnight, and a phone reads the QR code. Open (SPEC §12): whether friends can use it.

## Sub-tasks, Include in Quests, Daily Quest, monthly routines, connector steps (merged 2026-12-10, five stacked steps, branch `claude/subtasks-connector-d352c5`)
- Steps 1–5 (SPEC §5 Tasks, Sub-tasks; Random Quest; Dashboard Daily Quest; Routines; §10 connector): `tasks.parent_id / sort_order / include_in_quests / completed_with_parent` with `check_subtask_rules` (one level, 20 max); Parent Task page `/tasks/:id`, sub-task page `/steps/:id`; old checklist Steps and routine Break it down removed (Break it down now makes sub-tasks; `routines.task_id` unread, a later cleanup drops it); Include in Quests and the TV draw; Daily Quest widget (`daily_quests`, picks kept 7 days); routines repeat monthly (`ScheduleFields.vue`); connector `create_task` steps, `add_steps`, routine editing; a parent's priority goes to its steps from app and connector. Every finished quest counts for Quest Trophies (the same-day rule and `20261209050000` dropped).
- Migrations `20261209020000`, `030000`, `040000`, `060000`, `20261210020000` on dev and prod (2026-12-10, `--include-all`). Check: `subtasks.sql`, `subtasks.test.ts`, `changes.test.ts`, `subtasks.spec.ts`, `daily-quest.spec.ts`.
- Merge review (`medium`) found 3, all fixed with tests: a step's Complete wrote back the title from before an edit just saved; Claude's delete_item left a Parent Task's steps live; a cancelled step showed a Mark Incomplete that did nothing. Not checked: TV Your Day and monthly routines on the real TV. Open: Complete when earlier steps are still open (DECISIONS 2026-12-09 "step 2"); SPEC §10 Follow-up (connector editing every content type except the Journal).

## Focus dots glow, one dot component, Kept window, task delete confirm (merged 2026-12-10, branch `habit-kept-window`, PRs 135–137)
- Quiet-room dots glow green/blue/purple/orange for a task, habit, routine or quest the person finished; a screen plays only kinds new since its last check-in (each kind carries its set's counter); Full swells, Gentle glows, Off nothing (SPEC §5 Focus timer). One `FocusDots.vue` for the app and the TV (TV dots warm, 16 px, no drift on Chrome 63). Migrations `20261209010000_focus_dot_colours` and `20261210010000_focus_done_kind_seqs` on dev and prod. Check: `rls_focus_room.sql`, `dotGlow.test.ts`.
- Every task delete asks "Delete this task?" (`ConfirmTaskDelete.vue`); Focus ✕ clears the iPhone safe area. Kept N of the last M grows over as many scheduled days as the best streak; paused days take a place, so a long pause hides it (SPEC §5 Habits).
- Reviews: high-effort review found 5, 4 fixed with tests (re-finished kind while playing, Kept after a pause, a dedupe test that missed its check, TV dot size); the reduce-motion one was wrong (fades aren't movement). Merge review (`medium`) found only stale PROGRESS lines. Not yet checked: TV dots on the real TV, the ✕ on a real iPhone.

## Tags on every list, Pick 3 removed (merged 2026-12-02, branch `tag-views`)
- Pick 3 removed. One Tags button (Show only, Group by tag) at the right of each list's heading on every Tasks day list and Undated, Habits (grouped replaces Today / Not today), Routines and the Vault page. Vault buckets take tags (Bucket settings, `#word` in a new bucket's name; each person's own), counted on the Tags page and listed by Search's tag filter (SPEC §2 Tags on every list, DECISIONS 2026-12-02). Migration `20261202050000_vault_bucket_tags` on dev and prod.
- Review (`/code-review medium`) found 3: fixed with tests that focus fell to the page after Clear or a chip's ✕, and that grouped routine titles were the same heading level as their tag; the third (quick tag saves making duplicates) was wrong, since tag and link ids come from the name. Also: the footer tip is three lines (Did you know?, the tip, Next tip) with 20px above the credit (user). Help (Tasks, The Vault, Search, a tip) updated; 15 pictures retaken.

## Search and organization (merged 2026-12-02, branch `claude/mybrain-search-organization-d8iylv`)
- All seven steps of SPEC §11 Search and organization: the Important star on Vault items and journal days, bucket Sort and Find; Search Filters, suggested filters, short groups, Before I type and #tags in the box; #tags typed in titles, notes and Speak it; task Steps, Break it down into a linked routine, Group Undated by tag; Dashboard widgets with Arrange and the Important widget; From the Vault and Tidy up the Vault; Tips in the footer (DECISIONS 2026-12-02). Migrations `20261202010000_vault_important`, `20261202020000_routine_task_link`, `20261202030000_dashboard_layout`, `20261202040000_vault_resurfaced` on dev and prod; `test:db` and `test:flows` passed on dev.
- Merge review (`/code-review medium`) found 7, all fixed (bugs with tests): an offline Arrange change was replaced by the profile's older copy on the next visit; overlapping layout saves could land out of order; quick step ticks from the list could undo each other; #tags in steps added from the list weren't tagged; Recently added listed others' shared items; two-word suggestions with extra spaces stayed in the box; two misleading threshold comments. Help (Getting around, Orphans, Tasks, The Vault, Dashboard), the home page's Tasks and Dashboard lines and 12 pictures updated.

## Supabase advisor fixes (merged 2026-11-28, branch `advisor-fixes`)
- Security definer trigger functions no longer runnable by `anon`/`authenticated`; duplicate permissive policies on `events`, `event_invites`, `vault_buckets`, `vault_items` merged (same access); ten composite foreign keys indexed (migration `20261128000000_advisor_fixes`, DECISIONS 2026-11-28). First applied on prod from the SQL editor; the migration is safe to rerun. `rls_security.sql` now checks that no security definer trigger function, and nothing but `guest_*`/`tv_*`, is runnable signed out. Advisors after: security 91 warnings (all intended server functions, plus leaked password protection, which needs Pro), performance 0 warnings.

## Important journal days (merged 2026-11-27, branch `journal-important`)
- Each journal day has an Important toggle (star) by its heading; Search's Important journals chip lists those days, newest first, or the matching ones with words, in pages of 20 (SPEC §5 Journal, Global search and tags; DECISIONS 2026-11-27). Column `journal_entries.important` (migration `20261127010000_journal_important.sql`, dev and prod). Readable when the journal is locked (Privacy page says so); a locked important day is listed by date but no words find it.
- Merge review (`/code-review medium`) found 3, all fixed with tests: the toggle stayed on when the save failed; locked Important days matched plain searches by their date; the Important list stayed on a later page after new words. Help (Journal, Search) and the home page's Journal line updated; Journal pictures retaken.

## Refused fields; Claude runs test:db; dropped plans (merged via PR 112, branch `test-db-by-claude`)
- SPEC §5 Forms "When a save is refused" (DECISIONS 2026-11-25 "Refused fields"): `useFieldError` + `v-field-error` + `FieldError` in every form that refuses one field. The field is marked `aria-invalid`, described by its message, its fold-outs open and focus moves to it; a refusal while focus is already there, or with no field shown, is said through `announce()`. Picks from a time or day list clear it (`FIELD_CHANGED`). Editors check titles and names themselves (`messages.forms.titleNeeded`/`nameNeeded`, no browser pop-up); a refused field has a red border. Each Save shows only its own answer.
- Claude runs `npm run test:db` itself (37/37 passed). Dropped from the plan: wording and phone checks, guest poll, further iPhone work, Discord invites, the gamifying ideas, the smartwatch and the `.ics` feed; Download my data leaves out Cheers.
- Merge review (`/code-review medium`) found 3, all fixed with tests: earlier refusals stayed beside other boxes on the next Save (Contacts, event and task editors); the end time's message stayed after ticking All day; a twin saved with capitals was refused on the phone box.

## Architecture review 4, all seven candidates (merged via one PR, branch `setting-save`)
- Seven branches stacked and merged together (`docs/ARCHITECTURE_REVIEW_TASKS.md`, DECISIONS 2026-11-25 "Architecture review 4"): 2 one rule for my place in an event (declined events leave Search and links); 1 saving an event with invitees is one events action (Let them know uploads my change first); 3 one guest-messages module (subjects in `messages.ts`, the cancel preview pinned to `fill_message`); 4 a Capture draft module; 5 the keyring answers whether this device is unlocked, lock steps in a table; 6 sync timing in `sync/triggers.ts`, brain's leftover actions moved to their folders; 7 one helper for saving a setting (`useSettingSave`; a failed streak pause or Focus room change says so and goes back).
- Also: dropping out doesn't message guests (the host passes it on; SPEC §5 Cancelling), and the drop-out push says who dropped out (migration `20261125010000_dropout_names_who.sql`, dev and prod). Help: a drop-out step under Inviting people.
- Each branch got `/code-review medium` on its own diff; the merge review of the whole stack found nothing. Drafts for the user to check: `messages.profile.saveFailed`, `messages.notifications.webPushOffline`, `messages.serverList`, the guest subject lines (`messages.guestMessages`), `messages.cancelEvent.whoDrop` and the drop-out push title.

## Architecture review 3, all nine candidates (merged via one PR, branch `typed-fields`)
- Nine branches stacked and merged together (`docs/ARCHITECTURE_REVIEW_TASKS.md`, DECISIONS 2026-11-24 entries): 2 "Do it" and the slide complete, never toggle; 1 Capture files through each kind's own add; 3 close brain's raw `save`; 4 device settings (push, profile saves) behind seams; 6 `useServerList` (failed isn't empty, Try again); 7 `src/router/links.ts` (event links go to the event's day); 8 Focus and Breathe stores keep their own finish; 5 `src/time/days.ts` for day and clock maths (`src/tasks/days.ts` gone); 9 `useTypedField` shared by the date and time boxes (an emptied required box keeps the saved value, SPEC §5). Also the spec dropped converting any item to another type (never built).
- `/code-review medium`: 7 findings, all fixed (emptied availability times refused, a failed cheer switch no longer shows the old reaction, Capture says when a reminder passed mid-save, a link opens an event while another is only viewed, search links leave out a missing bucket or date, push subscribe errors reported). `npm run test:all` passed (Vitest 567, Playwright 842). No migration; Help and the home page unchanged (nothing they describe changed).

## Undo in place; Cheers offers are alerts; window focus flake (merged via PR #109, branch `session-lifecycle`)
- CI flaked on Android in the window focus tests: the Undo bar and a closing window fought over focus, and a trophy's "Share it in Cheers?" offer could take focus by itself. User chose **Undo in place** (SPEC §2; `src/composables/useUndoInPlace.ts`, `src/components/UndoLine.vue`, every former bar user) and Cheers offers as bell alerts kept 1 day (SPEC §5 Cheers, §6; `src/notifications/rules.ts`). A closing window leaves focus that already moved outside it (`restoreFocus`), and a line drawn behind a closing window waits for it (`focusWhenFree`). DECISIONS 2026-11-24 "Undo in place".
- Also: Escape in a search box closes its window (not while typing with an input method); a session start that failed is tried again on coming back; `expectFocused` (`e2e/support/focus.ts`) replaces `toBeFocused` in `a11y.spec.ts`; the voice capture test waits for buckets before naming one; the slow iPhone axe test gets `test.slow()`. Help: Getting around (Undo where it was) and Cheers (offers under the bell).
- Tests: `unit/undo/undo-in-place.test.ts` (placement, chained deletes, failed Undo), `unit/notifications/alerts.test.ts`, a session retry case, e2e Undo in place (calm-ux, a11y) and the alert offer (cheers). Focus tests 320/320 on Android. `/code-review medium`: 5 findings, all fixed. `npm run test:all` passed (Vitest 513, Playwright 839). No migration.

## One owner for the signed-in session (merged via PR, branch `session-lifecycle`)
- Architecture review 2, candidate 4 (DECISIONS 2026-11-24 "One owner for the signed-in session"). `src/stores/session.ts` (begin, data-reset check, sign out, Delete My Account with rollback, Delete my data); `src/session/adapter.ts` (Supabase sign-in, profile row, sync Remote, push; fake in `tests/support/fakeSession.ts`); App.vue and AccountView only route; the two deletes use the server seam. Bug fixed: Delete My Account also clears what the app remembered on the device.
- Tests: `unit/session/session.test.ts` (5, each red with its line broken). Code review found nothing. Full review passed before merge.

## Server calls behind one seam (merged via PR, branch `server-seam`)
- Architecture review 2, candidate 3 (DECISIONS 2026-11-24 "Server calls behind one seam"; SPEC §7 Things only the server can do). `src/server/server.ts` (offline refused before trying, `ServerError` reasons, `sayWhy`); `onServer` in `src/sync/actions.ts` flushes, calls, pulls the tables changed; brain actions for invites, cancel, drop out, answers, guest links, connections and Vault sharing (`brain.refresh` removed, `brain.syncNow` added); lint stops `supabase.rpc` outside the seam (Account's two deletes left for candidate 4). Migration `20261124120000_limit_error_code.sql`: limits raise P0429 so screens name them (dev and prod). Code review: every failing connect, request, link and invitee call now says why.
- Tests: `unit/server/server.test.ts` with `support/fakeServer.ts` (invite uploads my event first and shows invitations, cancel, leave bucket, offline not tried; each fails with its line broken); e2e: a server limit is named. `test:db` 36/36 on dev. Full review passed (Vitest 508, browser 833 on desktop, Android, iPhone).

## One module for "I finished it" (merged via PR, branch `finish-module`)
- Architecture review 2, candidates 1 and 6 (DECISIONS 2026-11-24 "One module for I finished it"). `src/trophies/keeper.ts`, started by `brain.start`, saves Firsts, trophy levels and their alerts whether or not anything is on screen, and says what it earned on the bus (`first`, `trophy`); `stores/celebrate.ts` only shows. `brain.finishFocus` / `finishBreathe`, Capture's Post Its through `brain.capture`, Cheers `shareCheer` / `cheerOn` (recheck trophies). Lint stops `.vue` files importing `achieved`. The keeper asks the server for counts only when signed in, so unit tests make no network calls.
- Tests: Focus, Breathe and Post It from Capture keep their activity and First with no celebration running (`celebrate.test.ts`, fail with the keeper off); sleeps replaced by `brain.trophiesIdle()`. Code review fixes: finishing after sign-out does nothing, an empty Post It shows its error, the keeper saves to its own store. Full review passed (Vitest 504, Playwright 832). Help unchanged (nothing on screen changed).

## Deletes return their own Undo (merged via PR, branch `undo-from-deletes`)
- Architecture review 2, candidate 2 (`docs/ARCHITECTURE_REVIEW_TASKS.md`; DECISIONS 2026-11-24 "Deletes return their own Undo"). `brain.remove` / `removeMany` return their Undo (`removeWithUndo` in `src/sync/actions.ts`); `brain.restore` is gone, so the type checker stops screens using it. `removeOrphan`'s Undo takes back the emptied-Orphans count (fixes Orphan wrangler inflating on delete → Undo → delete). Post Its use the shared Undo bar. A delete done from the keyboard moves focus to Undo, Escape closes it, focus then lands on the page heading or the Post It / Orphan card shown (`focusAfter`); Cheers' Share offer too.
- Tests: Orphan Undo case in `unit/sync/brain.test.ts` (fails without the fix); keyboard focus and Escape in `e2e/app/calm-ux.spec.ts`; Post It and Orphans keyboard Undo. Full review passed (Vitest 496, Playwright 832). Help: an Undo step in Getting around; pictures unchanged.

## Flaky tests fail CI, no fixed waits (merged via PR, branch `test-reliability`)
- Retro changes (DECISIONS 2026-11-24 "Flaky tests fail CI"): CI fails on a test that passes only on a retry; local runs keep a failed test's trace; `PW_LOG=1` prints page logs (`e2e/support/debug.ts`); lint blocks fixed waits in `src/tests/`; the CI-failing 50 ms sleep in `celebrate.test.ts` now waits for its result; `writing-tests/failing-tests.md` guide; merge steps in CLAUDE.md add `/code-review` and `gh pr merge --auto`.
- Done outside the repo: main requires the four CI checks (admins too), and the repo allows auto-merge.

## Escape leaves full screen writing (merged via PR, branch `fix-fullscreen-escape-flake`)
- **Bug:** Escape pressed while the writing had focus never closed full screen (or the Capture window): the editor (ProseMirror) cancels every Escape keydown, so the window never heard it. Every browser. The iPhone a11y test flaked (about 1 in 20) because Tab only sometimes left focus on the writing there.
- **Fix:** `RichTextEditor.vue` tells the editor to leave Escape alone. The a11y test now presses Escape straight after typing (it failed on desktop and iPhone before the fix). 40 iPhone repeats and the full review pass. Help unchanged.

## One way to read rows (merged via PR, branch `live-rows`, with PR #101's skills)
- Architecture review, grilled with the user (DECISIONS 2026-11-24 "One way to read rows"). `src/sync/useRows.ts` (`useRows`, `useRow`, `useDeviceQuery`, `readRows`, `findRow`); every read hides deleted rows unless asked, and so do `readTables` and `getRow`. All 27 pages switched; lint stops pages reading `brain.db` or using `useLiveQuery`. Bundles: `journal/dayData.ts`, `vault/useVisibleBuckets.ts`. Also merged the /retro and /improve-codebase-architecture skills (PR #101).
- Fixes: the routine run page says it can't find a deleted routine; Up next, the priority reminder, routine steps and the default bucket ignore a row deleted a moment earlier. Behaviour change (SPEC §5 Firsts): an undone quest no longer counts toward the quest First.
- Calendar: tapping an item reads its row when tapped. On iPhone the calendar drew items before the page's task and event lists arrived (each live query ~30 ms on WebKit, queued), so a quick tap opened nothing; the iPhone calendar tests caught it.
- Tests: `unit/sync/useRows.test.ts`, a First case in `celebrate.test.ts`, trophy history from the device in `trophies.test.ts`. Full review passed. Help and the home page unchanged (nothing a page does changed).

## Docs review (merged via PR #100, branch `grill-with-docs-skill`)
- Added the grill-with-docs skill (with grilling and domain-modeling). Reviewed the spec against the code with the user (DECISIONS 2026-11-24): new GLOSSARY.md; SPEC §4 matches the migrations; Connections moved into §5; email sending and Home Assistant dropped; README and .env.example updated.
- Code: Firsts say "New trophy: …"; unused confirmation messages removed; migration `20261124010000_no_email_for_app_users.sql` (app users get push only, `event_notify_method` dropped) applied to dev and prod, `test:db` passes.
- Help, home page and Bucket settings say "bucket" not "list", and "people" not "friends"; Cheers added to Help's Getting around; `help-inviting` picture retaken. Full review passed.

## Scheduled-job history cleanup (merged via PR, branch `cron-history-cleanup`)
- Supabase flagged 41 slow queries; nearly all are migrations, Supabase's own upkeep or the API server's schema reload. App queries average under 25 ms. The real issue: `cron.job_run_details` was never cleared (69k rows, 12 MB on dev).
- Migration `20261123010000_clean_cron_history.sql`: `clean_cron_history()` runs daily at 03:30 UTC and keeps 7 days. SPEC §6 updated. Applied to dev; check in `rls_notifications.sql`; `npm run test:db` passes (36 files). Applied to prod 2026-11-23 (job scheduled there too).
- `npm run test:all` passed (Vitest 489, Playwright 829).

## Voice capture (merged via PR, branch `voice-capture`)
- Agreed with the user 2026-11-20: SPEC §5 Quick capture (Speak it fills the form), §5 The Vault (default bucket), §4, §11; DECISIONS 2026-11-20. Pi and Home Assistant voice dropped.
- Built: the voice parser `src/voice/parse.ts` (loaded only once something is heard) and `findDate` in `time/parseDate.ts`; Speak it fills the Capture form, says what it filled in a status line, and has its own Undo in the form (the Undo bar sits behind the Capture window). Default bucket: Make this my default bucket in Bucket settings and in a shared bucket's window (`DefaultBucketCheck.vue`, `brain.setDefaultBucket`), listed first everywhere, preselected in Capture and Orphans.
- Migration `20261120010000_default_bucket.sql` (vault_buckets.is_default; vault_stars.starred and is_default) on dev and prod; `npm run test:db` passes (36 files). No Dexie version (no new indexes).
- Tests: `unit/voice/parse.test.ts`, default cases in `unit/vault/bucket-order`, `unit/vault/sharing`, `unit/sync/brain`; `e2e/capture/speak-it.spec.ts`; a default-bucket case in `e2e/vault/vault.spec.ts`. `npm run test:quick` passed (Vitest 489, Playwright 442).
- Help Capture and Vault steps and the home page Capture line updated (pictures unchanged: nothing they show changed). `npm run test:all` passed (Vitest 489, Playwright 829). Still to try: real speech on the phone.

## Connections in Account › People; Offsite connections (merged via PR, branch `people-connections-inline`)
- User 2026-11-19: Account › People shows Connections in full (shared `ConnectionsPanel.vue`, also the Connections page; order: requests, connections, sent, ways to connect), then "Your people" renamed **Offsite connections**, each with a hint saying what it is. Contacts window headed Contacts, with Connections and Offsite connections sections. SPEC §5, §10; DECISIONS 2026-11-19. Help Connections step and picture updated. `npm run test:all` passed (Vitest 449, Playwright 825).

## "Event news reaches me by" removed (merged via PR, branch `remove-notify-choice`)
- User 2026-11-19: no email or texting yet, so the Email / Text / Both choice is gone from Account › Events and the welcome step; event news is in-app only. `profiles.event_notify_method` stays (no migration) so the choice can return with email. SPEC §4, §5; DECISIONS 2026-11-19. `npm run test:all` passed (Vitest 449, Playwright 823; the a11y full-screen writing test flaked once on iPhone, 3/3 on rerun).

## ntfy and phone verification removed (merged via PR, branch `remove-ntfy-phone-verify`)
- ntfy is gone (Account › Reminders, senders, Privacy, spec), and so is the "Not verified yet" phone note and `profiles.phone_verified`; phones are plain contact info and never match accounts. Migration `20261119010000_remove_ntfy_phone_verify.sql` applied to dev and prod. No Dexie version needed (profiles aren't on devices). SQL checks updated (`rls_identity`, `rls_connections`, `rls_delete_my_data`); `npm run test:db` passes (36 files). `npm run test:all` passed (Vitest 449, Playwright 824).

## Stale tag links stuck in sync (merged via PR, branch `stale-tag-links`)
- Prod desktop showed "1 waiting to sync" forever: round 3 deleted non-task tag links on the server outright, so devices kept them; renaming or merging a tag moved a journal-entry link to the new tag and the server's `item_tags_item_type_check` refused it every retry. Dexie v19 removes tag links (and their waiting uploads) on anything but tasks, habits and routines. Test in `db-upgrade.test.ts`. `npm run test:all` passed (Vitest 449, Playwright 824). No spec or Help change (behaviour already matches SPEC §5).

## Capture keeps the chosen type (merged via PR, branch `capture-keep-type`)
- User 2026-11-18: after a save, Capture keeps the chosen type (and bucket) with an empty, focused box, instead of going back to Decide later. A Post It gets a fresh focused editor. SPEC §5 Quick capture; DECISIONS 2026-11-18. Tests: the Capture window case in `capture.spec.ts` and the first Post It case. `npm run test:quick` passed (Vitest 448, Playwright 437).
- Help Capture step says the type stays picked (picture unchanged). `npm run test:all` passed (Vitest 448, Playwright 824). Ideas for later in SPEC §10: mystery drops, combo meter, monthly challenge.

## Cheers: counts show zeros (merged via PR, branch `cheers-zero-counts`)
- My own post always shows the four icons with their numbers, zeros included; the "No cheers yet" line is gone.

## Shared Vaults: Show on my profile, Share with people (merged via PR, branch `shared-vaults`)
- User 2026-11-18 asked for Shared Vaults; Claude's proposal accepted "as suggested" (SPEC §5 The Vault, Shared Vaults; DECISIONS 2026-11-18). Step 1: Bucket settings › Sharing › **Show on my profile**; connections see shown buckets read-only on my profile (`connection_vault`, `ProfileVault.vue`); my own profile draws them from the device. Privacy page updated.
- All three migrations (`20261118030000`–`050000`) on dev and prod. Help (Vault, Connections), home page Vault line and the Vault pictures updated. `npm run test:all` passed (Vitest 448, Playwright 824).
- Step 2 built on the same branch: **Share with people** (`20261118040000_vault_shares.sql`, `..050000_vault_shares_realtime.sql`): `vault_shares` (read-only on the device), `vault_stars` (my star on shared buckets), `vault_items.added_by` (user_id stays the bucket owner; a trigger sets both), member RLS, `share_vault_bucket` / `unshare_vault_bucket` / `leave_vault_bucket` / `vault_people`, removing a connection ends shares, Delete my data un-marks my adds in others' buckets. Device: Dexie v18, `vault/sharing.ts` (`visibleBuckets`, `dropLostBuckets` after every pull), `BucketSharing.vue`, member Leave dialog, "Shared by"/"Shared with N"/"Added by", Capture/Dashboard/trophies use visible buckets (trophies count only my own).
- `npm run test:db` passes (36, new `rls_vault_shares.sql`); `npm run test:flows` passes with a new Shared Vaults walk (real API upserts as a member). `npm run test:quick` passed (Vitest 448, Playwright 437).

## Cheers: compact reactions, block icon, Hidden people (merged via PR, branch `cheers-slim-block`)
- User 2026-11-18. Cheering while stuck no longer counts after I got unstuck! (server bug). Reactions are one compact row: the picked icon coloured and bolder, the rest muted; tap mine to take back, another to switch (icons aren't disabled while sending, so focus stays). ⋯ menu replaced by a 🚫 icon that hides straight away with Undo. Hidden people fold-out lists each hide by the post I hid them from, with Show again (`cheer_hidden`, `cheer_unhide`; hides keep `post_kind`/`post_body`).
- Migration `20261118020000_cheers_hidden_list.sql` on dev and prod; `npm run test:db` passes (35), and `rls_cheers.sql` now clears real dev posts inside its rollback. `npm run test:all` passed (Vitest 445, Playwright 818; the celebrations reduce-motion test flaked once, 5/5 on rerun). Help Cheers steps, picture and Privacy updated. SPEC §4 cheer_tally, §5 Cheers, Trophies; DECISIONS 2026-11-18 Cheers.

## Vault add-bucket box back (merged via PR, branch `vault-add-bucket`)
- User 2026-11-18: only the + New bucket button was to go. The Vault page has an always-shown name box + Add bucket again; Help Vault step and picture updated. SPEC §5 Vault; DECISIONS 2026-11-18. `npm run test:all` passed (Playwright 816).

## Buttons answer every press (merged via PR, branch `button-feedback`)
- User 2026-11-18: couldn't tell whether Cheers Refresh did anything. Every button, role=button and summary now dips (scale 0.96) while pressed, or fades with reduce motion (`style.css`); Refresh reads "Refreshing…" then shows "Up to date.". SPEC §2; DECISIONS 2026-11-18. New Cheers e2e case; `npm run test:all` passed (Vitest 445, Playwright 816).

## Priority tasks merged into High tasks (merged via PR, branch `high-priority-tasks`)
- User 2026-11-18: a High task is a priority task (⚠ Priority label, like priority habits); no date or reminder needed; an optional Reminder time (High with a date only) gives the full-screen reminder on its day and while it carries over. Priority tasks, the Priority tab and their tables are removed (no users). SPEC §5 High-priority tasks and priority habits; DECISIONS 2026-11-18.
- Migration `20261118010000_high_priority_tasks.sql` on dev and prod; `npm run test:db` passes (35 files; `rls_focus_room.sql` now clears the room first, since real check-ins on dev broke it). Prod at merge.
- Help Priority topic rewritten; task, calendar and Dashboard pictures retaken. `npm run test:all`: Vitest 445, Playwright 814 passed, 1 flaky (Search window focus in `a11y.spec.ts`, passed 5 of 5 on rerun).

## Feedback: Vault, evening reminder, no waves (merged via PR, branch `feedback-vault-evening-waves`)
- Vault page: + New bucket removed (buckets are made from Capture; Help's Vault topic says so).
- Evening reminder names up to 3 things left, then "and N more" (`20261117070000_evening_reminder_names.sql`).
- Focus timer: Breathe button removed; waves removed altogether (user), along with the start screen: the stopwatch starts work right away; the dots stay (`20261117080000_focus_no_waves.sql`). Help and Privacy updated.
- Both migrations on dev and prod; `npm run test:db` passes (35 files). Help Vault picture retaken. `npm run test:all` passed: Vitest 446, Playwright 823. SPEC §4 focus_presence, §5 Vault, Journal, Breathe, Focus timer; DECISIONS 2026-11-17 Feedback.

## The focus room (merged via PR #84, branch `focus-room`)
- Database (`20261117050000_focus_room.sql`, dev and prod): `profiles.focus_room` (on by default), `focus_presence` (no write policies), `focus_room(phase, ends_at)` (check in, or just look: anonymous dots for others, how many join the next wave, whether it counts as together), `focus_leave()`, old check-ins cleared every 10 minutes. SQL checks `src/tests/db/rls_focus_room.sql` (all 35 files pass).
- App: the stopwatch opens a start screen (Start now, Join the :30 wave "in 10 min · 9 joining"); waiting for the wave (Start now instead); Sync with the next wave while off it (`src/focus/waves.ts`); the quiet room's dots, glowing when that person's part ends (`src/focus/room.ts`, check-ins in `stores/focus.ts`); Show me in the focus room in Account Settings; the Focused together trophy (5, 20, 50 days; `together` on the Focus session in `activity_log`). SPEC §5 Focus timer and DECISIONS 2026-11-17.
- Tests: `unit/focus/waves.test.ts`, a Focused together case in `unit/trophies/trophies.test.ts`, four new cases in `e2e/focus/focus-timer.spec.ts`, the focus room setting in `e2e/account/appearance-and-pause.spec.ts`, axe scan of the start screen. Existing tests that opened the timer now press Start now.
- Kept light for more users (`20261117060000_focus_room_lighter.sql`, dev and prod): at most 40 dots, each a short id and seconds left; automatic part-end check-ins wait a random 0–20 s; cleanup by the scheduled job only. SPEC notes: past 50 users, consider connections-only.
- Help (Focus timer steps; picture unchanged), home page Also list and Privacy page updated. `npm run test:all` passed: Vitest 453, Playwright 828.
- Not tried with two real accounts at once in a browser (the stand-in server covers the screens; `rls_focus_room.sql` covers the server).

## Cheers (branch `cheers`, PR #83)
- Database (`20261117010000_cheers.sql`, `…020000_cheers_unstuck_same_moment.sql`, on dev): `cheer_posts`, `cheer_reactions`, `cheer_blocks` (no read policy), `cheer_tally`; server functions `cheer_feed` (never the author; counts only on mine), `post_cheer` (10 per 24 h, unstuck tells everyone who reacted), `react_cheer` (one live reaction, not mine; alert once at 4), `unreact_cheer` (take it back; picking again isn't counted twice), `block_cheer_author`, `cheer_stuck_count`, `cheer_am_stuck`; `trophy_counts` gains the tally; Cheers alerts pushed like connection alerts; posts removed after 72 h; Delete my data gains Cheers; `activity_log` allows `breathe`. SQL checks `src/tests/db/rls_cheers.sql` (all 34 files pass).
- App: `/cheers` under More (`src/cheers/`, `src/stores/cheers.ts`): feed, I did it! (140 characters), I'm stuck (others stuck, a line, Breathe), four reactions, Hide posts from this person. The "Share it in Cheers?" offer uses the Undo bar with a Share label (user's choice). Finished Breathes are logged; new Firsts (Breathe, Cheers post, cheer) and trophies (Breathing days, Cheering others on, Cheering while stuck). SPEC §5 Cheers and DECISIONS 2026-11-17.
- Changes from the user: 10 posts in any 24 hours; an I got unstuck! button while stuck; tap my reaction again to take it back (`20261117030000`, `20261117040000`).
- Help: new Breathe and Cheers topics with pictures (the picture script hides the Undo bar); home page Also list gains Cheers and Breathe; Privacy page says what Cheers keeps and who sees it.
- Not tried against the real backend in a browser (the stand-in server covers the screens; `rls_cheers.sql` covers the database).

## Postgres skill and database check (branch `db-fk-indexes`)
- Added Supabase's `supabase-postgres-best-practices` skill (`.claude/skills/`, our standards win), new database safety rules (CODING_STANDARDS §9) and two accessibility rules (§7); DECISIONS 2026-11-15 Skills review.
- Checked the dev database against the rules: policies, RLS, views and `security definer` functions all pass; 9 foreign key columns had no index, now added (`20261115020000_fk_indexes.sql`).
- **Merge tasks and priority tasks** (user idea, 2026-11-15): built 2026-11-18, see "Priority tasks merged into High tasks" above.
- **Guest poll ("When can you come?"):** for guests without accounts, through their answer link: the host offers a few times, guests answer Prefer, Yes or No (like Outlook's Scheduling Poll). SPEC §10 Scheduler "Later". Agree the details with the user first.

## Breathe, then Cheers and the focus room (branch `social-breathe`, from `modern-web-audit`; not merged)
- Agreed with the user 2026-11-15: SPEC §5 Breathe, §5 Cheers, §5 Focus timer (waves, quiet room), §4 tables, §6 Cheers alerts; DECISIONS 2026-11-15. "Past you" only for past actions (SPEC §2 Voice, CODING_STANDARDS).
- **Breathe built:** header button (wind icon), also on the Focus timer screen. A 5-minute window with a ring that grows 4 s and shrinks 6 s (`src/breathe/`, `stores/breathe.ts`, ring keyframes in `style.css`); still with reduce motion; vibrates at the end; screen kept awake (`composables/useWakeLock.ts`, now shared with the Focus timer). Tests: `unit/breathe/breathe.test.ts`, `e2e/breathe/breathe.spec.ts`, axe scan; header count is 7 now and still fits at 320 px.
- Wording is plain for now; the user adds jokes. Help: the Focus timer topic mentions Breathe (no picture of its own yet; add a Breathe topic and picture with Cheers).
- Next: Cheers (tables, server functions, feed, I did it / I'm stuck / I got unstuck, reactions, Block), then the focus room. Both need migrations.

## Modern web guidance audit (branch `modern-web-audit`, not merged)
- Added the `modern-web-guidance` skill (GoogleChrome) with a Baseline Widely available policy in CLAUDE.md, then audited the app against it. SPEC §2 Accessibility (windows) and §8 Browser colours; DECISIONS 2026-11-15.
- Windows close on an outside click with the browser's own `closedby="any"` (set for every window in `src/a11y/focus.ts`); our click code now runs only where that's missing (Safari). Scrolling over a window or its backdrop no longer scrolls the page (`overscroll-behavior` in `style.css`; Chrome and Firefox).
- The three hand-built full-screen overlays are real `<dialog>`s: Focus timer (Escape minimizes), priority reminder (`closedby="none"`, reopens if a browser closes it anyway), full-screen writing (the editor moves into its own window with Teleport). Fixes: the priority reminder used to sit under an open window, where it couldn't be used; Escape in full-screen writing inside a window closed that window too.
- `<meta name="color-scheme">` in `index.html`; `theme-color` follows the chosen Appearance (`src/ui/appearance.ts`).
- Tests: full-screen writing opened from Capture (a11y.spec), reminder over an open window (priority.spec), top-bar colour (appearance-and-pause.spec); each fails on the old code. Quick checks pass; the full review runs at merge.
- Not done: the forms guide (how errors are shown and announced) wasn't compared in depth.

## Evening reminder, journal Edit, See all trophies (merged via PR, branch `evening-reminder`)
- SPEC §5 Journal, §2 Rows look alike, §5 Trophies; DECISIONS 2026-11-15. The journal reminder became the **evening reminder**: on at 9:00 pm by default, sent only if something for today is left (open tasks due or carried over, habits, routines, priority tasks, unwritten journal), saying how many; opens the Dashboard. Column renamed `evening_reminder_time`, reminder kind `evening`; existing accounts set to 9:00 pm.
- Past journal days have an Edit button; the date is plain text. See all trophies shows only earned ones; started ones are in the Locked window with progress.
- Migration `20261115010000_evening_reminder.sql`: dev and prod migrated; `npm run test:db` passes. Prod first refused it (old `journal` reminder rows renamed before the check was loosened; fixed the order). Help: Journal (Edit) and Reminders (evening reminder) steps; `help-reminders` picture retaken. `npm run test:all` passed.
- Still to try: the 9 pm push arriving on the phone tonight.

## Journal lock (merged via PR, branch `journal-lock`)
- SPEC §5 Locking my journal; DECISIONS 2026-11-13 (user: opt in, unlock remembered until sign out, yes/no answer and word count stay readable, journal only, passkeys now). Encryption at the sync boundary (`src/journal/lockingRemote.ts`, AES-256-GCM per field, `enc:v1:`), passphrase (PBKDF2 600k) + recovery key + passkeys (WebAuthn PRF). `word_count`/`has_writing` drive trophies, streaks, Up next, dashboard and the reminder. Lock card under Account Settings; match hint and Show passphrase checkbox.
- Migration `20261113010000_journal_lock.sql`: dev and prod migrated; `npm run test:db` passes. Help topic "Locking your journal" (picture `help-journal-lock`), home page "Also" line, Privacy page updated. Verified on dev: a real entry is stored as `enc:v1:` with word count readable.
- Found by the full review: a badge message could be lost when catch-up saved the same badge at that moment (`celebrate.ts` now notes it before saving); a new device showed the Journal editor before the lock had downloaded (now "Checking whether your journal is locked…").
- Still to try: a real passkey on a phone (PRF support varies by phone and password manager).

## Calendar Scheduler (merged via PR, branch `scheduler`)
- SPEC §10 Connections, Scheduler; DECISIONS 2026-11-12 Scheduler (user: as recommended, after comparing with Outlook). Migration `20261112060000_scheduler.sql` (events.show_as, event_invites.optional, free_busy with a `shares` row and `level`, invite_people keeps optional, `set_invite_optional`, event_people gives the host user_id and optional): dev and prod migrated (second prod push confirms up to date).
- Fixed: busy times were only read for the next 14 days (later events showed everyone free); a connection who doesn't share showed as free (now unknown); Maybe counted as busy (now tentative).
- Event editor: free / busy / maybe busy / unknown on every connection (invited or new) and the host, "2 of 3 are free then", Optional per connection, Show me as Busy or Free, Find a time (up to 5, Good/Fair/Poor, says who can't make it; `src/events/useScheduling.ts`, `FindATime.vue`, `findTimes` in `availability.ts`). Calendar: My availability window, Work hours shortcut, shaded not-available times in Week and Day with a key in words (`myUnavailable`).
- Tests: `src/tests/unit/events/availability.test.ts`, `src/tests/e2e/events/scheduler.spec.ts`, `src/tests/db/rls_scheduling.sql`. Help topic "Finding a time" with its picture; home page Calendar line mentions finding a time. Full review passed (2026-11-12): Vitest 409, Playwright 777, no failures; `npm run test:db` 32 files pass.

## iPhone support, Phase 3 (branch `iphone`)
- Stays a web app. Browser tests now also run as an iPhone (Playwright WebKit "iPhone 14", service workers off there because WebKit sends service-worker requests past the stand-in server); CI installs WebKit too. Fixed for iPhone: text links (`sms:NUMBER&body=`), full-screen Home Screen tags and safe-area padding, persistent storage request, an iPhone-specific Reminders message when not installed. Docs "On an iPhone" section; Features mentions iPhone. Tests skipped on iPhone only where they don't apply (mouse hover/drag, Tab to links, Chrome-only touch, long clock fast-forwards that take over a minute on WebKit).
- Still to check on a real iPhone (user): Google sign-in returning to the installed app, voice capture, push reminders arriving.
- Vitest 286, Playwright 898 (3 profiles).

## Type it like you'd say it + feedback round 4 (merged via PR, branch `natural-capture`)
- Type it like you'd say it: removed before release (user: guessing would get things wrong or make people learn how to type). Dropped for good 2026-11-11.
- Feedback round 4 (SPEC §14 2026-11-10): close ✕ in every window (`CloseX.vue`) and click-outside closing (`closeOnOutsideClick` in `src/a11y/focus.ts`); More details fold-outs (`MoreOptions.vue`) in Capture and the task, habit, event, quest, Vault and priority editors; formatted notes (`NotesEditor.vue`, `RichNotes.vue`, `storedNotes`/`textLines` in `journal/body.ts`; search reads words only, calendar files get plain lines); one date/time display (`dayLabel`, `timeLabel`, `dayTimeLabel`, `momentLabel` in `ui/dates.ts`); type-or-pick date box (`DateInput.vue`, `time/parseDate.ts`); shared habit form (`HabitFields.vue`: repeats on with how often, bordered Reminders box); journal tomorrow box as big as the writing; quests stay after done (`quest_logs`), Pick and delete in the list, done count, yesterday's quests on the Dashboard; calendar opens on the month, read-only item window (`CalendarItemDialog.vue`) with Edit in place; Delete my data in orange (`--warning`).
- `npm run test:db` passed (user ran it, 2026-11-10).
- Migration `20261110010000_quest_logs.sql` (quest_logs, done quests back to open with their completion logged, priority description limit 20,000). Dev migrated. `src/tests/db/rls_quest_logs.sql` written; `npm run test:db` passes. Prod migrated 2026-11-10 (quest_logs and task_cleared; second push confirms up to date).
- Tests: the feedback-round-4 tests (now split by feature), calendar-item scan in `src/tests/e2e/accessibility/a11y.spec.ts`; many existing browser tests updated for the new layout and for the user's own wording edits in `messages.ts`.
- Tests in two levels: `npm run test:quick` while coding; `npm run test:all` (three devices) only when the user says merge, merging only if it passes.
- Calm by design (SPEC §2, user approved with tweaks): warm palette with soft blue accent and muted status colours (`style.css`, `priorityDot`); outline icons (`AppIcon.vue`, `ui/icons.ts`) instead of emoji; shorter hints and "Save task"-style buttons (user's joke lines untouched); more spacing, 1.5 line height, no italics; Undo bar (`stores/undo.ts`, `UndoBar.vue`) replacing confirmations for single deletes and list clears (events with guests, habits, routines, buckets, Delete my data and Delete My Account still confirm); Dashboard key numbers and favorite buckets first, the rest in More stats; More details in routine and bucket editors. Tests `src/tests/unit/undo/undo.test.ts`, `src/tests/e2e/app/calm-ux.spec.ts`.
- UI consistency round: one soft check-mark choice style (`selected`/`.choice-on`); routine form laid out like habits; Edit button on every task and priority row (`rowAction`); priority tasks always in the future (`firstFutureDay`, `isLater`); Vault notes under title, bucket in More details; pink Post Its removed; Dashboard key row = days since worst day, longest current streak, best streak ever, smaller yesterday numbers.
- Test cleanup (user asked): removed 16 browser tests and 1 unit test that repeated others or checked removed features (titles and sideways scroll repeated in app-shell, the old notifications box, Profile and Inbox address renames, "no tags here", "no Add box", "no Add a task for tomorrow", a second habit-editor axe scan, duplicate every-2-weeks, Capture habit, Undo, calendar task and ✕ tests, simple menu-link checks). Desktop quick suite: 318 tests, about a minute.
- Features and Docs pages removed (user, to save tokens); dropped for good 2026-11-11.
- Merge review (2026-11-10): first `npm run test:all` had 3 failures. Two were a real race: journal saves for the same day running at once (writing + tomorrow box, quick Yes/No taps) could each create an entry, giving two entries for one day. Fixed by running a day's journal saves one at a time (`oneAtATime` in `stores/brain.ts`); test in `src/tests/unit/sync/brain.test.ts`. Second run found two more races: a pull that began before my latest change uploaded could put the older server copy back over it (Yes/No flipping back); pulls now never replace a row with an older `updated_at` (`pullTable` in `sync/engine.ts`, test in `engine.test.ts`). And a routine opened before its steps downloaded showed one blank step (saving could drop the steps); the editor now fills them in when they arrive if the blank step is untouched (`RoutineEditor.vue`, test in `src/tests/e2e/routines/routines.spec.ts`). `npm run test:db` passes (26 files); dev migrated.
- Clear crossed-off tasks (user chose hide, keep history): `tasks.cleared_at` (migration `20261110020000_task_cleared.sql`, dev migrated), `clearDone`/`clearedForDay` in `tasks/rules.ts`, button on the Tasks page.

## Header and token savings (merged via PR, branch `header`)
- SPEC §2 Header (user's choices, 2026-11-10): `AppHeader.vue` on phones and wide screens: Account (profile picture or person icon, falls back if the picture fails), Focus timer (stopwatch), alerts bell, Sign out (asks first), sync status (dot only on phones). Phones keep My Brain and Search there; wide screens keep them in the side menu. Account and Focus timer left More. Icons wrap onto a second line on very narrow screens.
- Also on this branch: token savings (SPEC decisions moved to `docs/DECISIONS.md`, old progress to `docs/PROGRESS_ARCHIVE.md`, reading rule in CLAUDE.md).
- Tests: `src/tests/e2e/app/header.spec.ts`; `goTo('Account')` now uses the header. Quick checks pass; Android checked for the changed tests. `npm run test:all` passed (2026-11-11): Vitest 319, Playwright 958 (3 profiles).

## Header on one line, sign out moved (merged via PR, branch `header-one-line`)
- User: everything on one line; on phones a Home icon instead of "My Brain". Controls 44 px, 40 px under 360 px wide; nothing wraps at 320 px (SPEC §2 Header, DECISIONS 2026-11-11). Tests in `src/tests/e2e/app/header.spec.ts` at 320, 360 and 412 px.
- Sign out removed from the header (user); on the Account page it's now its own always-visible row right under Your profile, out of the Account group with Delete account. Test in `src/tests/e2e/account/account-layout.spec.ts`. `npm run test:all` passed (2026-11-11): Vitest 319, Playwright 967.

## Targeted phone tests (merged via PR, branch `phone-tests`)
- Android and iPhone run only device-sensitive browser tests: whole files in `PHONE_FILES` (`playwright.config.ts`) plus `@phone` tags (SPEC §3, DECISIONS 2026-11-11). `npm run test:all` passes: 671 browser runs (was 967), 3.8 min (was 4.4).

## No thick focus ring in formatted-text boxes (merged via PR, branch `editor-focus`)
- User: the thick blue ring around the writing area while typing is gone (`.rich[contenteditable='true']:focus-visible` in `style.css`); the box's frame still turns accent while focused (2.4.7). `npm run test:all` passed 2026-11-12 apart from iPhone page loads dropping their connection to the test server ("Failure when receiving data from the peer", different tests each run); the iPhone a11y file passes with one retry.

## Home page and Help (merged via PR, branch `help-and-home`)
- User brought back Features/Docs as a signed-out marketing home page at `/` (`src/home/LandingView.vue`, `HomeView.vue` switches to the Dashboard when signed in) and a Help page at `/help` (`src/help/HelpView.vue`), under More and linked from Account. Two buttons, both Google sign-in (Sign in at the top; Create a free account in the hero and at the end). `/sign-in` goes to `/` (keeps `?deleted=1`); `SignInView.vue` removed; the home page is now the one indexed page (canonical, sitemap). SPEC §5 Home page and Help, §3 Navigation, §8; DECISIONS 2026-11-12; CLAUDE.md rule: update Help and the home page at merge time.
- Private habits removed (user): no Private checkbox (habit editor, Capture, Orphans) or badge. Column dropped (user: only their own devices run the app): migration `20261112050000_drop_habit_private.sql`, dev migrated; prod migrated 2026-11-12 after the deploy was live (second push confirms up to date). The device database (version 15) removes the field from stored habits and waiting uploads; test `src/tests/unit/sync/db-upgrade.test.ts`. Privacy policy line about shared streaks and private habits replaced with what connections see on a profile. SPEC §4, §5 Habits, DECISIONS 2026-11-12.
- Celebrations test flakes fixed at two causes: (1) badges (and habit history) only counted as downloaded when the whole first sync of every table finished; each table now counts as soon as its own rows are stored (`onDownloaded` in `sync/engine.ts`, `READY_TABLES` in `stores/brain.ts`; test in `src/tests/unit/sync/engine.test.ts`), and those tables download first (`SYNC_TABLES` order). (2) The real race: the badge catch-up on app start could quietly save "first task" (or first journal) from the thing I had just done while its celebration waited for badges to download, so the celebration found it already saved and said nothing. A badge catch-up saved after the moment I earned it still gets its message (`quietlySaved` in `stores/celebrate.ts`; test in `src/tests/unit/celebrate/celebrate.test.ts`).
- Account page axe flake fixed: a saved person's Edit button was named "Edit <name>" while showing name and email (label-content-name-mismatch, WCAG 2.5.3); it only failed when the list had loaded before the scan. Its name now includes everything shown (`shownAs` in `events/people.ts`).
- Search test flakes fixed at the cause: the header showed before the router had worked out the first page, so a tap on Search in that gap was undone (the window closes on navigation) when the first navigation landed. `showChrome` in `App.vue` now waits for `route.matched`. Before: 5 of 25 repeated runs failed; after: 60 of 60 passed.
- Pictures: `npm run docs:images` (`playwright.help.config.ts`, `scripts/help-images/`: sample data, shot list, highlight ring, WebP via the browser) writes 30 dark-mode phone screenshots to `public/help/` (~750 KB, not precached).
- Tests: home page and its three sign-in buttons (`app-shell.spec.ts`), Help under More with topic focus and Account link (`src/tests/e2e/help/help.spec.ts`), axe on Home (signed out) and Help, every topic has its picture (`src/tests/unit/help/pictures.test.ts`), router guard and SEO tests updated. After the flake fixes, `npm run test:quick` passed 3 runs in a row with no failures. Full review passed (2026-11-12): Vitest 404, Playwright 772, no failures; `npm run test:db` 32 files pass.

## Connection pushes (merged via PR, branch `connection-pushes`)
- Connection requests and acceptances are now pushed (Web Push and/or ntfy) by a new every-minute job, `send_connection_pushes`, from the existing alert. Held during quiet hours; not pushed if already seen or over a day old; `notifications.pushed_at` stays set once pushed (trigger). SPEC §5 Connections and §6, DECISIONS 2026-11-12. Alexa/voice dropped from the plan (user).
- Migration `20261112040000_connection_pushes.sql`: dev and prod migrated (second prod push confirms up to date). Test `src/tests/db/rls_connection_pushes.sql`; `npm run test:db` (32 files), `npm run test:flows` pass; full review passed (2026-11-12): Vitest 400, Playwright 759, no failures.

## Flaky iPhone page loads fixed (merged via PR, branch `flaky-iphone`)
- Cause: WebKit shares one connection across all tests on a worker (Chromium opens one per test), and `vite preview` (Node) closed connections idle 5 s, so a test's first page load could hit a connection being closed ("Failure when receiving data from the peer", about 1 in 300 iPhone runs, only under full three-device load). Fix: `preview-keep-alive` plugin in `vite.config.ts` turns the idle timeout off on the test server only. Full browser suite twice over: 1,518 passed, 0 failed (before: 1 failed).

## Celebrations (merged via PR, branch `celebrations`)
- SPEC §5 Celebrations and §2 (no sounds; Focus chime stays). Event hook `src/celebrate/bus.ts` (the data store says what was finished), rules in `src/celebrate/rules.ts`, `stores/celebrate.ts` (level, confetti, messages, badges, next-day alert), `CelebrationLayer.vue`, styles at the end of `style.css` (`html[data-celebrate]`). Screens: task check draws in, habit ring and streak bounce, routine progress bar and finished badge, Capture button pulse, journal glow and Saved stamp, Focus ripple and today's total, Orphans all sorted, Trophies in Dashboard More stats, Celebrations setting under Your profile.
- Migration `20261111010000_celebrations.sql` (badges table, profiles.celebrations). Dev migrated; `npm run test:db` passes (27 files, new `rls_badges.sql`). Prod migrated 2026-11-11 (second push confirms up to date). `npm run test:all` passed (2026-11-11): Vitest 334, Playwright 686; a first run had one iPhone page load drop its connection to the test server, which passed on rerun.
- Tests: `src/tests/unit/celebrate/celebrate.test.ts`, `src/tests/e2e/celebrate/celebrations.spec.ts`; `src/tests/e2e/capture/capture.spec.ts` now expects the Orphans all-sorted message. Quick checks pass (Vitest 334, desktop browser tests pass). Wording in `messages.celebrations` is plain, so the user can add their own jokes.

## Check mark fix (merged via PR, branch `fix-check-mark`)
- Chosen options showed "✓�a0" before their name: the `.choice-on::before` rule in `style.css` had a null character where `\00a0` should be (since feedback round 4). Now `'\2713\00a0'`; test in `src/tests/e2e/capture/capture.spec.ts` checks the drawn mark. Priority fix: only that test was run (desktop and iPhone), at the user's request.

## Trophies section, empty bell, perfect-day re-check (merged via PR #51, branch `trophies-section`)
- Trophies has its own Dashboard section (3 newest badges, See all trophies); the yesterday box lists badges earned yesterday. The bell with no alerts shows a fading "All caught up." The perfect-day check reruns after each visit's first download. No migration. Full review: 721/722; the one iPhone my-people failure passed 3/3 alone. Note: `test:all` hangs after the last test on this machine; check the log and end the leftover processes.

## Form cleanup (merged via PR #52, branch `form-cleanup`)
- New routines default to Run anytime (`newRoutine` in `stores/brain.ts`). More details never holds one item or notes: notes moved out in the task and event editors and Capture; the quest, priority task, bucket and routine editors and Capture's Vault and quest forms have no More details. Habit form (`HabitFields.vue`): Private first, Reminders a fold-out (opens when a time or Priority is set), tags in view, 24 px between sections. Routine form: 24 px between sections, reminder time without the Reminders box. SPEC §5 Forms, Habits, Routines, Quick capture; DECISIONS 2026-11-11.
- Tests: `src/tests/e2e/app/forms.spec.ts` and `habits/form.spec.ts` (forms and habit layout), plus updates in capture, habits, routines, a11y and others. No migration. Full review: Vitest 335, Playwright 692/693; the one iPhone dashboard habit-stats failure passed 3/3 alone. User will fine-tune spacing themselves.

## Plan trimmed (2026-11-11, user)
- Still to build: Phase 2: email sending (domain + Resend), Home Assistant, smartwatch.
- Dropped: Alexa/voice (user, 2026-11-12), "Just this date" answers, Features and Docs pages, Type it like you'd say it, automatic texting (SMS), Capacitor Android app, social streaks and leaderboards, the Raspberry Pi display. SPEC, CLAUDE.md, CODING_STANDARDS and README updated; DECISIONS 2026-11-11.

## Tags page (merged via PR #53, branch `tags-page`)
- SPEC §5 Tags page: `/tags` (`TagsView.vue`, `TagEditor.vue`), linked from a Tags row on the Account page. Counts per tag (`tagUsage`), rename (`renameOutcome`; real renames make a new tag and move the links), merge (`moveLinks`), delete; each returns an Undo (`renameTag`, `mergeTags`, `deleteTag` in `stores/brain.ts`). Tapping a tag opens Search filtered to it (`search.open(tagId)`). No migration.
- Tests: `src/tests/unit/tags/tags-page.test.ts`, `src/tests/e2e/tags/tags.spec.ts`, Tags page in the `src/tests/e2e/accessibility/a11y.spec.ts` page list. Also carried the plan-trim doc changes. Full review passed (2026-11-11): Vitest 342, Playwright 707.

## Event form, form spacing and Trophies (merged via PR, branch `trophies`)
- Event editor (SPEC §5 Calendar): Schedule fold-out (All day, Starts, Ends, Repeat, Reminder; open for new events, summary says when) and Attendees fold-out (`EventPeople.vue`: who's going first, then inviting, then "Guests can see who's going"); More details gone. Test helpers `src/tests/e2e/support/events.ts` (`openSchedule`, `openAttendees`).
- Open fold-out headers (`MoreOptions.vue`, `AccountGroup.vue`) get a soft accent tint; nested ones only follow their own state (SPEC §5 Forms).
- Every form: sections `gap-8`, field titles `pb-2` (user's own edits as the pattern; SPEC §5 Forms Spacing).
- Trophies (SPEC §5 Trophies): `src/trophies/definitions.ts` (40 trophies as data, six tiers), `rules.ts` (`trophyValues` from history, comebacks), `board.ts` (what the Dashboard shows), `server.ts` (`trophy_counts`). `TrophiesSection.vue` / `TrophyCard.vue` on the Dashboard (newest 3, See all by category with progress, See locked trophies window). `stores/celebrate.ts` checks trophies after each achievement and on catch-up; the first run on a device is one alert; later levels get a burst and message. Comebacks: away 7+ days, journal after 2+ days, carried-over and old Undated tasks.
- Migration `20261111020000_trophies.sql` (badges.levels, activity_log, trophy_counts). Dev migrated; `npm run test:db` passes (28 files, new `rls_trophies.sql`). Prod migrated 2026-11-11 (second push confirms up to date).
- Tests: `src/tests/unit/trophies/trophies.test.ts`, trophy tests in `src/tests/unit/celebrate/celebrate.test.ts`, `src/tests/e2e/trophies/trophies.spec.ts`, event-form tests in `src/tests/e2e/events/event-form.spec.ts`. The e2e fake marks trophies as already worked out on the device (so the first-run alert doesn't cover screens). Account page regrouped by the user (Account Settings group); Celebrations moved into it with its own Save; account-layout tests rewritten for it. Full review (2026-11-11): Vitest 368, Playwright 711/714; the 3 iPhone failures (a dropped test-server connection, two slow loads) passed 2/2 alone.

## Project folders reorganized (merged via PR #55, branch `reorganize`)
- Feature folders (`src/<feature>/` with the page, rules and `components/`); shared pieces only in `src/components/`; all tests in `src/tests/{unit,integration,e2e,db}/<feature>/` (CODING_STANDARDS §1, §3, §11; DECISIONS 2026-11-11). File moves and import rewrites only, no behaviour change. Configs updated (Vitest include, Playwright testDir, tsconfigs, `scripts/test-db.mjs`). Full review passed (2026-11-11): Vitest 368, Playwright 710, no failures.
- Testing skill `.claude/skills/writing-tests/SKILL.md` (adapted from PostHog's general rules; CLAUDE.md and CODING_STANDARDS §11 point to it). Test review against it: about 1,000 typed-out wordings in browser tests now come from `messages.ts` (exact matches, plus messages built from values); 5 pixel-gap checks removed (styling checks that are spec rules kept); 4 tests removed (a wording-only test and three duplicates); unit tests read wording from messages too. Fixed waits left on purpose: the security "nothing must happen" wait, the 320 px reflow settle, the drag helper's human pacing, and the unit-test settle helpers.


## Tests regrouped, wording tests removed (merged via PR #56, branch `regroup-tests`)
- The old feedback-round and step 9 test files are split by feature into `src/tests/{unit,e2e}/<feature>/` (new folders: `e2e/app`, `e2e/sync`, `e2e/focus`, `e2e/search`, `e2e/vault`, `unit/vault`, `unit/search`, `unit/focus`); Account page and navigation tests moved out of `e2e/habits/habits.spec.ts` into `e2e/account/account-page.spec.ts` and `e2e/app/navigation.spec.ts`.
- User rule (writing-tests skill): if it can't break the website, don't test it. No tests of wording, past-you voice or that messages.ts is used. Removed 7 wording-only tests (empty states, "past you would be proud", "nothing fits") and wording-only lines (intro and hint text) inside others. Full review (2026-11-11): Vitest 368 (47 files), Playwright 696/697; the iPhone failure was the nine-page security test running near the 30 s limit, now `test.slow()` and passing 21/21.

## Code review: speed and cleanup (merged via PR #57, branch `review-cleanup`)
- Speed: closed editor windows no longer load the formatting editor (`src/components/EditorDialog.vue`, used by the task, habit, quest, Vault item, bucket, event, routine and priority editors); search builds its index only while open; sync downloads 6 tables at a time, skips older queued copies of a row, waits 0.5 s on Realtime bursts and batches multi-row deletes (`removeMany` in `sync/engine.ts`); the priority reminder reads only today's logs; `useLiveQuery` uses `shallowRef`; Capture's form and the date library load on first use (`src/time/typedDate.ts`, `src/time/months.ts`); sign-in reads the profile once. Startup JavaScript 230 → 204 kB gzipped.
- Cleanup: shared `primaryButton`, `fieldLabel`, `deleteLink`, `checkbox` and others in `ui/styles.ts`; `WeekdayPicker.vue`; one icon set (`AppIcon`, unused icons removed); `ui/storage.ts`; `dayOf` in `tasks/days.ts`; `brain.save`/`brain.remove` replace 17 one-line wrappers; unused packages (`temporal-polyfill`, `@netlify/functions`), code and wording removed; SPEC and CODING_STANDARDS updated.
- Tests: Playwright builds with `vite build` and never reuses a server; CI runs on pull requests only. New unit tests: latest copy uploads once, several rows deleted at once, Realtime changes arrive (`src/tests/unit/sync/`). Quick checks pass: Vitest 371, desktop browser tests 359 (4 skipped); lint clean. Full review passed (2026-11-11): Vitest 371, Playwright 697 (32 skipped), no failures. No migration.

## Code review fixes (merged via PR, branch `code-review-fixes`)
- From [docs/CODE_REVIEW_TASKS.md](docs/CODE_REVIEW_TASKS.md); user's choices in DECISIONS 2026-11-11. SPEC §5 Account page, Accounts and contact info, §7 updated.
- Security: migration `20261111030000_identity_lock.sql` (profile email always the sign-in email, owners can't set `phone_verified`, phones only match accounts once verified, `shared_streaks()` dropped, "Everyone" visibility gone). Sign out uploads, then deletes the device copy and remembered settings (asks first if changes can't upload). S4 already safe (two-column foreign keys). S5 (narrower CSP) skipped, optional.
- Speed: streaks 2.4 s → 0.08 s for 12 habits × 2 years (`dayStatuses` in `habits/rules.ts`, cached formatters); Habits page works each habit out once and refreshes misses only when a deadline passes; pulls skip rows already on the device; tables read in parallel (`readTables`), Dashboard reads each once; uploads batched (50 per request, one at a time if refused); deleted rows leave the device after 30 days (safe tables only); `stores/profile.ts` reads the profile once. P7 skipped (only if measurably slow).
- Clean code: `stores/brain.ts` 802 → 376 lines, actions in `src/<feature>/actions.ts`; `useNow`, `TypeToConfirmDialog`, `sync/ids.ts`; spec references and step comments fixed; unused nav wording removed. Hand-written button classes left for the UI review round.
- Found while testing: Capture closed itself when opened while the first page was loading (`CaptureDialog.vue` now ignores the first navigation). Still flaky, pre-existing (fails on main too, ~2 in 12 under load): `priority.spec.ts` one-off date, typed and saved before the date reader loads.
- Dev and prod migrated (second prod push confirms up to date); `npm run test:db` passes (29 files, new `rls_identity.sql`); `npm run test:flows` passes. Full review (2026-11-11): Vitest 375, Playwright 696/700; the 4 failures passed alone (two are the date-box race above, in `priority.spec.ts` and `shared-events.spec.ts` availability; the iPhone Dashboard habit-stats and dark a11y calendar-window flakes).

## Date box race fixed (branch `fix-date-race`)
- A full date (YYYY-MM-DD) typed or pasted is used at once, before the typed-date reader loads (`time/isoDate.ts`, `DateInput.vue`), so a quick Save never loses it (SPEC §5 Date fields; DECISIONS 2026-11-11). Test `src/tests/unit/time/date-input.test.ts`. The two flaky date tests passed 30/30 under load. No migration. Full review (2026-11-11): Vitest 376, Playwright 700/700, no failures.

## Celebrations test clock (branch `fix-celebrate-clock`)
- CI failed on every branch when it ran between 4 and 7 am UTC: two celebrations unit tests used the real clock and device timezone, so finishing a task earned Early bird too; and one test group kept localStorage between tests, so a leftover "trophies worked out" flag made catch-up announce a trophy instead of adding it quietly. Those test groups now run at a fixed midday in UTC and start each test with empty storage (`src/tests/unit/celebrate/celebrate.test.ts`). Vitest 375 passes in UTC, Los Angeles and Auckland. No app change.
- UI review written as proposed spec changes in [docs/UI_REVIEW_TASKS.md](docs/UI_REVIEW_TASKS.md) (not in SPEC yet; user's choices filled in).

## UI review B: consistency and forms (branch `ui-consistency`)
- From [docs/UI_REVIEW_TASKS.md](docs/UI_REVIEW_TASKS.md) (C1–C8, M1–M2); SPEC §2 (Rows, Adding, Check circles, colours), §3 Navigation icons, §5 Tasks, Quick capture, Account page, Random Quest, Dashboard; DECISIONS 2026-11-12.
- Rows (user's choice): title opens the editor, a trash can ends the row (`RowDelete.vue`); Edit buttons gone on tasks, priority tasks, routines, journal (tap the day) and my people. Habit, routine and priority-task trash cans ask first.
- Adding: `PageHeading.vue` + `NewButton.vue` on Tasks, Habits, Routines, Priority, Calendar, Quests (new: + New quest), Vault (+ New bucket, + New item in a bucket); task, quest and Vault item editors have a new mode.
- One `CheckCircle.vue` (44 px target, drawn check) for tasks, habits and Vault items; one `PriorityPicker.vue` (Low, Medium, High) in Capture and the task editor; Tasks tabs and Calendar view switch get the check mark (its CSS mark is no longer read out by screen readers); Tasks day nav has bordered arrows and a Today button.
- Red only for errors: missed habit ring muted, Most missed bars neutral, Cancel event and Drop out orange (`warningButton`, `warningOutline`). Icons on every menu item. 37 hand-written bordered buttons now use `smallButton`.
- Account: groups no longer nested; Celebrations saves on change. Capture's Save looks like the editors' and says what it saves.
- Tests: `src/tests/e2e/app/rows-and-adding.spec.ts` (new), plus updates where tests clicked the old Edit buttons or Capture's "Save". Full review (2026-11-12): Vitest 376, Playwright 710/711 (32 skipped); the one iPhone failure (a dropped test-server connection on the Connections scan) passed 4/4 alone. No migration.

## UI review A: flow (merged via PR, branch `ui-flow`)
- From [docs/UI_REVIEW_TASKS.md](docs/UI_REVIEW_TASKS.md) F1–F3; SPEC §5 Quick capture (text box first, Orphans one at a time) and Tasks; DECISIONS 2026-11-12.
- Capture opens on the text box (focused) with the type chips under it, Decide later chosen; choosing a type keeps the text (first line title, rest notes). Shared text fills the box. No Back button any more.
- Orphans: one card at a time, oldest first, "1 of N", Skip (back of the line while on the page), trash can with Undo, and five file buttons (Habit and Post It are new; `brain.convert` makes Post Its, `brain.removeOrphan`).
- Tasks carried over twice: Tomorrow and Undated (one tap, Undo) beside Cancel task (`moveTask` in `tasks/rules.ts`).
- Tests: `src/tests/e2e/capture/orphans.spec.ts` (new), capture and tasks specs updated, orphan delete trophy in `unit/sync/brain.test.ts`. Quick checks pass (Vitest 377, lint, types; desktop capture, orphans, tasks, a11y 104 passed). Full review (2026-11-12): Vitest 377, Playwright 715/716 (32 skipped); the one iPhone failure (a dropped test-server connection on the Tags page) passed 6/6 alone. No migration.

## UI review C: ADHD fit (merged via PR, branch `ui-adhd`)
- From [docs/UI_REVIEW_TASKS.md](docs/UI_REVIEW_TASKS.md) H1–H3; SPEC §5 Habits, Dashboard, Tasks; DECISIONS 2026-11-12.
- Habits: "Kept N of the last M" beside the streak (`keptLately` in `habits/rules.ts`); missed circle has no ✕. Dashboard "Most missed" is now "Needs some love".
- Tasks: one muted line above the list (`tasks-line`; intro only in the line or on the Priority tab); Pick 3 toggle on today when more than 3 are open, rest folded under Show the rest (`pickThree` in `tasks/rules.ts`, remembered as `tasks.pickThree`).
- Tests: unit `habits/rules.test.ts`, `tasks/rules.test.ts`; e2e `tasks/tasks.spec.ts`. Quick checks pass (Vitest 381, desktop browser 376, lint). Full review (2026-11-12): Vitest 381, Playwright 717/718 (32 skipped); the one iPhone failure (a dropped test-server connection on the Terms page) passed 6/6 alone. No migration.

## UI review D: new features (merged via PR, branch `ui-features`)
- From [docs/UI_REVIEW_TASKS.md](docs/UI_REVIEW_TASKS.md) N1–N3; SPEC §3 Visual style, §4 habit_pauses, §5 Random Quest, Habits, Account page; DECISIONS 2026-11-12.
- Quest Picker: today's open tasks and Undated tasks are in the draw (`tasksInDraw`, `pickFromDraw` in `quests/picker.ts`); a picked task has Done, Do it today (Undated) and Re-roll; quest stats untouched.
- Pause all streaks: Account Settings checkbox; `habit_pauses` table synced like other habits; paused days are a new `paused` day status (no streak change, no misses, still checkable); streaks, Dashboard, Journal, priority alarms and the server reminder job skip them; Habits page shows one line while paused; Delete my data (Habits) removes pauses. Habit misses wait until pauses have downloaded.
- Appearance: System, Light, Dark in Account Settings (`ui/appearance.ts`, `profiles.appearance`, kept on the device as `my-brain:appearance`); dark colours also apply with `data-theme="dark"`; Calendar follows it.
- Migration `20261112010000_pause_streaks_appearance.sql`: applied to dev; `npm run test:db` passes (30 files, new `rls_habit_pauses.sql`). Prod migrated (second push confirms up to date).
- Tests: unit `quests/picker.test.ts`, `habits/rules.test.ts`; e2e `account/appearance-and-pause.spec.ts` (new), `quests/quests.spec.ts`. Full review (2026-11-12): Vitest 387, Playwright 718/721 (32 skipped); the 3 iPhone failures (dropped test-server connections on a11y page loads) passed 18/18 alone.

## Profiles (merged via PR, branch `routines-credit`)
- SPEC §5 Profiles, §8 Search engines; DECISIONS 2026-11-12 Profiles. Also carries the earlier uncommitted No SMS / Discord doc edits.
- `/people/:id` (`src/profiles/ProfileView.vue`), opened from a connection's name on the Connections page: picture (`src/components/UserAvatar.vue`, now also on the Account page), name, earned trophies as tier-coloured icons (`ProfileTrophies.vue`, `--tier-*` tokens in `style.css`), Invite to event window (`InviteToEventDialog.vue`, `inviteChoices` in `src/profiles/rules.ts`: my upcoming events, Invited / Full) and New event (`src/events/startWith.ts` hands the person to the Calendar's new-event editor). No streaks, no online status.
- "Who sees my profile" setting removed (Account page, profile store, messages).
- Trophies on a profile use the Dashboard's own parts: `TrophyGroups.vue` and `TrophyDetailsDialog.vue` (shared with `TrophiesSection.vue`); someone else's details window shows how a trophy is earned instead of "You kept…". Tier colour tokens dropped.
- Vault bucket: + New item removed (the Add an item box stays); its unused editor new-mode removed (SPEC §2 Adding).
- Guest invite report (2026-11-12): prod showed the friend answered from the guest link without an account, then signed up from the page's offer. The offer now shows only after answering and says it's optional (`GuestRsvpView.vue`, `messages.guest.signUp`; test in `guest-links.spec.ts`).
- Contacts window shows a saved person who is also a connection only once, as the connection (`people_who_are_connections()` matching the connection's sign-in email or phone in any format via `phone_key`; `ContactsDialog.vue`). Migration `20261112030000_people_who_are_connections.sql`: dev migrated, `npm run test:db` passes (check in `rls_connect_part3.sql`), `npm run test:flows` passes. Prod not migrated yet (both new migrations go right before merge).
- **View my profile** link beside Save profile in Your profile: `/people/<my id>` shows my own profile from this device (name, picture, live trophies), without Invite to event.
- Migration `20261112020000_profiles.sql`: `connection_profile(friend)` (connections only, not blocked, never anon), `invite_people` skips a connection already invited to the event, `streak_visibility` column and `visibility` type dropped. Dev migrated; `npm run test:db` passes (31 files, new `rls_connection_profile.sql`; `rls_connections.sql` now expects one invite per event); `npm run test:flows` passes. **Prod not migrated yet** (do it right before merge; old clients writing `streak_visibility` fail until the deploy lands).
- `public/robots.txt` (allow all) and `X-Robots-Tag: noindex, nofollow` in `public/_headers` for every route but `/` and `/sign-in`; `src/tests/unit/security/robots.test.ts` fails if a new route lacks it.
- Tests: `src/tests/unit/profiles/rules.test.ts`, `src/tests/e2e/profiles/profiles.spec.ts`, Profile page and Invite window axe scans + 320 px reflow with an unbroken name in `a11y.spec.ts`, Account page test updated. Full review (2026-11-12): Vitest 395, Playwright 748/750 (30 skipped); the 2 iPhone failures (dropped test-server connections on a11y page loads) passed 12/12 alone.

## Dashboard trimmed + guidance (merged via PR, branch `dashboard-trim`)
- User: long-run stats were noise next to Trophies. Removed More stats, the Longest current streak and Best streak ever cards, and the period dropdown (SPEC §5 Dashboard, DECISIONS 2026-11-12). Dashboard is now Post Its, yesterday, Days since your worst day, favorite buckets, Trophies. Tests for the removed stats deleted; `journalStreaks` test moved to `src/tests/unit/dashboard/journal-streaks.test.ts` (Trophies use it). Quick checks pass (Vitest 378, desktop 374).
- Dashboard guidance (SPEC §5 Dashboard, DECISIONS 2026-11-12 Dashboard guidance): **Up next** card (`src/dashboard/upNext.ts` rules, `src/dashboard/components/UpNextCard.vue`): one suggestion in order priority items, habits due within 2 h (keep it going at 3+ days), routines past their time, events within 2 h, tasks carried over 3+ times (Today / Undated / Cancel task with Undo), today's tasks, Orphans, tonight's journal (journal reminder time or 7 pm), then Pick a quest; Something else skips until tomorrow on this device. **Close to a trophy** line in Trophies (`closestTrophy` in `trophies/board.ts`, 75%). **Yesterday's leftovers** in the yesterday box (`yesterdayLeftovers`): Undated or Let it go, with Undo. No migration.
- Tests: `src/tests/unit/dashboard/up-next.test.ts`, Up next and leftovers in `src/tests/e2e/dashboard/dashboard.spec.ts`, close-to-a-trophy in `src/tests/e2e/trophies/trophies.spec.ts`. Full review passed (2026-11-12): Vitest 390, Playwright 722 (32 skipped), no failures. No migration.


## Shared forms (merged via PR, branch `form-fields`)
- User: forms kept drifting (quest editor dropdowns vs Capture chips; Priority tab New button in its own row). New rule CODING_STANDARDS §6 "Forms and page parts are shared, never copied", pointer in CLAUDE.md, SPEC §5 Forms, DECISIONS 2026-11-12.
- One form per item type: `TaskFields`, `QuestFields`, `VaultItemFields` (with `BucketChoice`: chips up to 10 buckets, dropdown beyond), `PostItColors`, alongside `HabitFields`; shared `ChoiceChips` and `TitleField`. Used by Capture, the editors and Orphans (Orphans now picks a bucket, then Save to the Vault). Capture's Vault form gained rating and link (More details); the task editor shows Priority and tags in view. Priority tab's New button is in the Tasks page heading.
- Lint (`eslint.config.ts`): the listed form files can't draw their own `input`/`select`/`textarea`/`fieldset`; `NewButton` only in `*View.vue`; `chip` only in ChoiceChips (and listed toggles).
- Tests updated for the new layouts; new: bucket dropdown above 10 and Capture rating/link (`capture.spec.ts`), Priority New in the heading (`forms.spec.ts`). Full review (2026-11-12): Vitest 390, Playwright 726/729; two iPhone dropped test-server connections passed alone, and the iPhone Capture rating/link test saved before buckets downloaded (test now waits for the preselected bucket; passes on all three). No migration.

## Quest rows on phones + worst-day page (merged via PR, branch `quest-rows`)
- User: short quest titles were squeezed into a column of letters on a phone by the chips beside them. The title now gets the full row width, chips under it (`QuestsView.vue`; SPEC §5 Random Quest). Test in `src/tests/e2e/quests/quest-list.spec.ts` (fails on the old layout). Also made a Capture quest test match "Ugh" exactly (it could hit the Strikethrough button). Quick checks pass.
- Also on this branch: Days since your worst day moved beside the Post Its (left of them; under them on a phone; on top without them), drawn as a tear-off calendar page (`src/dashboard/components/WorstDayPad.vue`, `.tearpad` in `style.css`); yesterday moved under Up next; the Dashboard is no longer wider on big screens. SPEC §5 Dashboard. Layout tests in `src/tests/e2e/dashboard/dashboard.spec.ts`. Full review passed (2026-11-12): Vitest 390, Playwright 729, no failures. No migration.

## Worst-day chalkboard (merged via PR, branch `chalkboard`)
- User: the tear-off page becomes a chalkboard. `src/dashboard/components/WorstDayBoard.vue` (was WorstDayPad), `.chalkboard` / `.chalk` in `style.css`: black slate, no frame or ledge (user), chalk-white handwriting-font number; above the Post Its on a phone (user); Post It stack 20 px narrower beside it (sm and up) so the gap grows by 10 px (user); then one chalkboard behind both, Post Its taped to it, full width on a phone (user); editing a Post It scrolls its top and toolbar into view under the header (found by the iPhone axe scan; `revealNote` once per edit on the editor's `focus` event, `scroll-margin-top` on formatted-text boxes); same in light and dark. SPEC §5 Dashboard. Full review (2026-11-12): Vitest 390, Playwright 727/729; the two failures were dropped iPhone test-server connections and passed alone. No migration.

## Routines finish and resume, footer credit (branch `routines-credit`)
- Routines (SPEC §5 Routines, DECISIONS 2026-11-12): finishing the last step goes back to the Routines page (the run-anytime "finished, Start again" screen is gone; Start begins a fresh run). A finished run with skipped steps shows Resume ("Done today, 2 skipped"), which goes over just those steps; Completed turns the step's log into completed (`resumableRun`, `skippedSteps`, `completeSkipped` in `routines/rules.ts`, `completeSkippedStep` in `routines/actions.ts`). No migration.
- Footer credit (SPEC §2 Credit): `src/components/AppFooter.vue` in `App.vue`, "Conceived of by Jordan Buermann © <this year>" linking to LinkedIn, clear of the tab bar and Capture button. CLAUDE.md "Credit in the footer" asks anyone building a copy to keep it. README has "Run your own copy".
- Tests: unit `routines/rules.test.ts` (Resume), e2e `routines/routines.spec.ts` (finish goes back, Resume), `app/header.spec.ts` (credit link, not covered at 320 px; fails when the room is removed), celebration test updated, © allowed in the no-emoji check. Footer year is the current year; MIT `LICENSE`, `package.json` author. Full review (2026-11-12): Vitest 392, Playwright 731/733 (30 skipped); the two failures (a dropped iPhone test-server connection, a desktop celebrations-Off flake) passed 3/3 and 5/5 alone. No migration.

## SEO and link previews (merged via PR #72, branch `seo`)
- SPEC §8 (user approved the audit proposal, 2026-11-12): shared links show a preview (name, one line, `public/og-image.png` 1200×630 with alt text), the same for every link so nothing private reaches preview services. Tags come from `src/seo/rules.ts` via `build/seo.ts`, with full addresses from Netlify's `URL` (live site for local builds); wording in `messages.seo`. Redraw the picture with `npm run og-image`.
- Real 404s: `netlify.toml` lists every route with 200, anything else gets the app with 404 and a Page not found page (`src/seo/NotFoundView.vue`, works signed out). Canonical link on the sign-in page only (`src/seo/canonical.ts`); build writes `sitemap.xml` and the robots.txt Sitemap line. `theme-color` and manifest colours follow the calm palette (light and dark). Share picture kept out of the offline cache.
- Tests: `src/tests/unit/seo/seo.test.ts` (Netlify routes match the router, canonical, full preview addresses, picture size), robots test skips the catch-all, signed-out 404 in `e2e/app/app-shell.spec.ts`, Page not found in the a11y page list. Quick checks: Vitest 400, desktop 396/397 (the celebrations badge test flaked once, passed 3/3 alone). No migration. Full review: Vitest 400, Playwright 757/759; the two phone a11y failures (Search window focus on Android, Calendar item window on iPhone) passed 3/3 and 6/6 alone. Live site checked: tags present, unknown paths 404, sitemap and picture served.


## Step 1 — Foundation (done; merging via PR #1)

Done:
- Spec saved to `docs/SPEC.md`; `CLAUDE.md` and this file created.
- Vue 3 + Vite + TypeScript + Tailwind v4 + Vue Router + Pinia scaffold (§3).
- Vitest with first passing test; Playwright (desktop Chromium + Pixel 7) with first passing tests (§3 Testing).
- ESLint + `vue-tsc` type checking.
- GitHub Actions CI: lint, typecheck, Vitest, Playwright on every PR and push to main (§3).
- `netlify.toml` (build, SPA redirect, functions dir) and `.env.example` (§13).

Account walkthrough and remaining step 1 items (§13):
- ~~Domain name question~~ — answered: none for now (SPEC §13, §14).
- ~~Netlify deploy budget~~ — decided: merge to main once per build step (SPEC §3, §14).
- ~~Netlify site~~ — created: https://myadhdbrain.netlify.app (first `main` build expected to fail until step 1 is merged).
- ~~Two Supabase projects~~ — created (dev + prod, us-east-1); CLI linked to dev; dev keys in `.env.local` and verified.
- ~~Google Cloud OAuth client~~ — done; Google enabled in both Supabase projects.
- ~~Base schema with RLS~~ — `profiles` + shared conventions migrated to dev (not yet prod).
- ~~Google sign-in in the app~~ — sign-in screen, auth guard, sign out.
- ~~Netlify env vars~~ — set per context; Google sign-in works on the Deploy Preview.
- ~~Apply migration to prod~~ — applied 2026-11-06.

## Step 2 — PWA shell, offline storage, sync queue, quick capture (done; merged via PR #2)

Done:
- Sync layer chosen: custom Dexie queue (SPEC §7, §14). Wording approved.
- Migration `20261106010000_capture.sql`: tasks, vault buckets/items, quests, inbox with RLS, Realtime, starter buckets.
- Sync engine (`src/sync`), capture logic and conversion (`src/capture`), brain store.
- PWA: manifest, icons, Capture shortcut, Web Share Target, service worker (offline app start).
- Screens: capture (with mic), inbox filing, sync indicator, persistent Capture button, calm light/dark theme.
- Tests: 39 Vitest, 32 Playwright (incl. offline capture and offline app start), SQL checks `rls_capture.sql`.

Left in step 2:
- ~~Capture migration on dev~~ — applied; `npm run test:db` passes (profiles + capture).
- ~~First milestone~~ — capture works from phone and laptop, including offline, on Deploy Preview 2 (confirmed by the user 2026-11-06).
- ~~Capture migration on prod~~ — applied 2026-11-06; merged PR #2.

## Step 3 — Tasks (done; merged via PR #3)

Done:
- Spec: priorities Low/Medium/High (green/yellow/red dot), default Low; red text only for carry-over; today follows the device timezone (§5, §14).
- Migration `20261106020000_task_priority.sql` (levels 1–3, default Low).
- Task rules (`src/tasks`): carry-over from dates, day lists, Undated, ordering, cross off, cancel.
- Tasks screen is now the home screen: Today/Undated tabs, day navigation, add, edit, delete with confirmation, Cancel/Edit after two carry-overs.
- Wording drafted in `src/messages.ts` (user asked Claude to choose).
- Tests: 57 Vitest (19 with a mocked clock: midnight, DST spring/fall, timezone travel), 58 Playwright (incl. rollover at midnight with the app open), `rls_tasks.sql`.

- Dev migrated; `npm run test:db` passes (3 files). Tested on Deploy Preview 3 in the user's Chrome against dev: add, priority edit, cross off, Undated, delete with confirmation (test task soft-deleted).
- Prod migrated (capture + priority; the step 2 capture migration had been missing on prod, see SPEC §14). Sync queue now retries refused changes on every sync.

Left in step 3:
- ~~Merge PR #3~~ — merged 2026-11-06 with the user's OK.

## Step 4 — Random Quest (done; merged via PR #4)

Done:
- Spec: energy Meh < Ugh < Medicated, time buckets, last-3 recent rule, untagged quests match any filter (§5, §14).
- Migration `20261106030000_quest_levels.sql`; `rls_quests.sql`.
- Picker (`src/quests/picker.ts`) with 15 Vitest tests; Quests screen with filters, pick/accept/re-roll/done, In progress, add/edit/delete.
- Playwright: 7 quest tests (x2 devices), stable over 3 repeats.
- Dev + prod migrated (prod confirmed up to date); `npm run test:db` passes (4 files). Tested on Deploy Preview 4 in Chrome against dev: add, set Meh/30 min, filtered pick, re-roll, delete (test quest soft-deleted).

- User-requested change: Capture is type-first with a form per type (only title required); new quests default Meh / 30 min everywhere; Quests page Add box removed (SPEC §5, §14). 80 Vitest, 80 Playwright (stable over 2 repeats).

Left in step 4:
- ~~Test type-first capture on Deploy Preview 4~~ — done in Chrome (quest captured with Meh / 30 min defaults, then deleted). ~~Merge PR #4~~ — merged 2026-11-06 with the user's OK (includes type-first capture and the Needs setup energy level).

## Between steps 4 and 5 — energy levels (branch `energy-levels`, PR #5)

- User's request: remove Meh, add Fun between Ugh and Needs setup, default Ugh (SPEC §5, §14). Meh quests migrate to Ugh.
- Dev migrated (2 Meh quests became Ugh); `npm run test:db` passes. Prod is migrated at merge time, because the live app still saves Meh until this deploys.
- User chose to ship this together with step 5 (saves a production deploy): `step-5-habits` is built on top of it.

## Step 5 — Habits, streaks, private habits, Profile page (done; merged via PR #6, includes the energy change from PR #5)

Done:
- Spec: timer starts at notify time, chosen weekdays, visibility only-me by default and editable, misses logged, shared_streaks view (§5, §14). Left text-only menu (slide-out on phones), replacing the bottom bar at the user's request.
- Migration `20261106060000_habits.sql`: habits, habit_logs (one per habit per day), RLS, Realtime, `shared_streaks` restricted view. Dev migrated; `rls_habits.sql` passes.
- Habit rules (`src/habits/rules.ts`): weekdays, deadlines across DST, streaks/best from logs, misses, undo, deterministic log ids.
- Habits page (exact tag line), habit editor, Profile page (name, bio, visibility, streaks without private habits, sign out).
- Fixed while building: reactive objects could not be saved to IndexedDB; a fresh device could invent misses before downloading history.
- Tests: 105 Vitest (habits with mocked clock), 106 Playwright, 5 SQL check files.

Left in step 5:
- ~~Chrome test on Deploy Preview 6~~ — created a habit, completed it (streak 1, fixed log id on dev), Profile showed it under the Google name, deleted it. ~~Prod migrations (energy + habits)~~ — applied right before merge. ~~Merge~~ — merged 2026-11-06 with the user's OK.

## Fix after step 5 — habit created after its timer window (done; merged via PR #7)

- Creation day is due by midnight; wrong early "missed" logs are removed automatically. Also shipped the user's own wording tweaks ("message tweaks"); tests and spec follow them.

## Step 6 — Routines and completion stats (done; merged via PR #8)

Done:
- Spec: chosen weekdays, completed = reached the last step, unstarted scheduled days count as possible, run screen URL for step 7 notifications (§5, §14).
- Migration `20261106070000_routines.sql`: routines, routine_steps, routine_runs (one per day), routine_step_logs (one per step per run), RLS, Realtime. Dev migrated; `rls_routines.sql` passes.
- Routine rules (`src/routines/rules.ts`) with 12 Vitest tests; Routines page with stats, run screen (Skip / Completed with cross-out), editor with ordered steps.
- Playwright: 9 routine tests (x2 devices), stable over 3 repeats.

Left in step 6:
- ~~Chrome test on Deploy Preview 8~~ — created a 2-step routine, ran it (Completed then Skip), saw it finish and show 1 of 1 days (100%); dev logs matched; deleted it. ~~Prod migration~~ — applied right before merge. ~~Merge~~ — merged 2026-11-06 with the user's OK.

## Step 7 — Notifications, priority habits and tasks (done, PR #9)

Done:
- Spec: Supabase Cron scheduler (user approved), priority habits, priority tasks one-off or weekdays, reminder offers slide/Snooze 10 min/Cancel (§5, §6, §14).
- Migration `20261106080000_notifications.sql`: priority flag on habits, priority_tasks + logs, reminder_state (snooze/cancel/last sent), push_subscriptions, notification_log, `due_reminders()`, `send_due_reminders()` (ntfy direct via pg_net, Web Push via Netlify function), cleanup of gone subscriptions, two cron jobs. `rls_reminders.sql` passes.
- Migration `20261106090000_shared_streaks_function.sql`: `shared_streaks` view replaced by a function (Supabase security advisor flagged the owner-rights view).
- Netlify function `send-push` (shared secret; no database access). Custom service worker with push + notification click deep links. Fixed on preview: web-push 4 is ESM with named exports only.
- App: full-screen priority reminder with slide to complete, Snooze, Cancel; Priority checkbox on habits; Tasks > Priority tab; reminder settings on Profile (device push, ntfy topic, quiet hours).
- Fixed: a background streak refresh could overwrite a habit edit (now a one-step patch).
- Netlify env vars set (VAPID keys, subject, push secret; secrets marked secret). Vault secrets `push_function_url` and `push_secret` set on dev and prod by the user (Claude may not write secret stores).
- Dev and prod migrated and verified (2 cron jobs, 2 Vault secrets on prod). Deploy Preview 9 checked in Chrome: priority task overlay, real slide drag completes it, settings render; test task soft-deleted.
- "Powered by Netlify" badge overlapped the Capture button: it is a Netlify setting (Project configuration > General), turned off by the user.

Next: user tries a real reminder on the phone (turn on device notifications on each device; optional ntfy topic).

## Step 8 — Journal (done, PR #10)

Done:
- Spec §5 Journal and §14 decision (user's answers; wording approved with two changes: "Tell me about it", "Past you let you down").
- Migration `20261106100000_journal.sql`: `journal_entries` (one per day, stats JSON, stats_final, auto), `quests.completed_at` (backfilled), `profiles.journal_reminder_time`, journal reminder in `due_reminders()`. Dev migrated; `rls_journal.sql` passes.
- App: Journal page (menu), today's stats as rings/bars/chips, writing saved as you type, tasks for tomorrow (source journal), earlier entries editable; missed days written by the app and frozen; journal reminder setting on Profile.
- Tests: `src/journal/stats.test.ts`, `e2e/journal.spec.ts`. Vitest 146, Playwright 164, SQL 8 files.

- PR #10; Deploy Preview 10 checked in Chrome (today entry created, writing saves; test text cleared). Fixed a stray dot on empty rings. Prod migrated and verified.

- Clarified (user): an entry is only written for me on a day I did something. No starting-point entry; start date kept on the device; idle days hidden.

Merged and live.

## Journal editing (branch `journal-editor`)
- User asked: bigger writing area with full screen, formatted text (bold, lists, links...), and "Add a task for tomorrow" in its own box opening the Capture screen.
- Tiptap editor (pinned 3.32.0) with toolbar: bold, italic, underline, strikethrough, heading, bullets, numbers, checklist, quote, link, full screen. Writing stored as cleaned HTML (DOMPurify); old plain-text entries open as paragraphs.
- Capture opened from the Journal: Task chosen, tomorrow's date, source journal, returns to the Journal after saving.
- Capture is now a window (modal) over the current page, from the Capture button and from the Journal's "Add a task for tomorrow" (stays ready for the next task; closing returns to the writing). The /capture page remains for the home-screen shortcut and sharing from other apps.
- Checklist items on one line; toolbar scrolls sideways with Full screen pinned.
- Toolbar buttons keep focus in the writing (phone keyboard stays open).
- Profile renamed to Account (/account; /profile redirects). Bio removed (column left unused). Settings tidied into two cards: Your profile, Reminders.
- Delete My Account: confirmation with typed DELETE; migration `20261106110000_delete_account.sql` (`delete_my_account()`, cascades everything); clears this device's copy and push subscription; `rls_account.sql` passes on dev. Dev and prod migrated. Tests: `src/journal/body.test.ts`, more in `e2e/journal.spec.ts`. Vitest 159, Playwright 184, SQL 9 files.

## Step 9 — The Vault, search and tags, calendar (done, PR #12)

Done:
- Spec §4/§5/§14 (user's choices; approved). Search runs on the device instead of Postgres full-text (approved).
- Migration `20261106120000_vault_events_tags.sql`: bucket check-off, item rating/link/checked, `events` with `event_occurs_on()`, `tags` (unique name per user ignoring case) and `item_tags`, event reminders in `due_reminders()` (now with a `detail` column) and wording. Dev migrated; `rls_vault_events_tags.sql` passes; reminder job still succeeding.
- App: The Vault page (buckets, items, check-off, Clear checked, ratings, links/maps, bucket settings, reorder, delete with items); tags on tasks, quests, vault items, journal entries, events (same tag id on every device); Search window from the menu and phone header, grouped results, tag filters, opens items where they live; Calendar page (FullCalendar 7, month/week/day) with dated tasks, priority tasks and events; event editor with repeat and reminder.
- Fixed while testing: typing quickly in the Vault's add box could lose an item.
- Tests: `src/step9.rules.test.ts`, `e2e/step9.spec.ts`. Vitest 172, Playwright 216, SQL 10 files.

- PR #12; Deploy Preview 12 checked in Chrome (vault add, check off, Clear checked; event created, found by search, opened and deleted; test data deleted). Prod migrated and verified.

- The Vault buckets now sort by drag and drop (SortableJS, drag handle; arrow keys on the handle too), replacing the up/down buttons.

- Anywhere we sort is drag and drop (user): shared `useDragSort` helper; routine steps now drag too. New spec principle "Sort by dragging".

Merged and live.

## Routines: habit steps and run anytime (branch `routine-habits`)
- User's idea; spec approved. Migration `20261106130000_routine_habits_anytime.sql` (weekdays nullable, no reminder for run-anytime, habit_id on steps, one-run-per-day index dropped in favour of fixed ids). Dev migrated; `rls_routine_habits.sql` passes.
- Habit steps: picked in the editor; completing completes the habit; habit already done is passed (and logged); skipping leaves the habit open; left out on days the habit isn't scheduled; deleting a habit removes its steps.
- Run anytime: no weekdays/reminder, never missed, progress kept across days, Start again; stats show times finished; journal counts its progress on the day.
- Tests: `src/routines/habits-anytime.test.ts`, more in `e2e/routines.spec.ts`. Vitest 179, Playwright 232, SQL 11 files.
- PR #13; Deploy Preview 13 checked in Chrome (run-anytime routine created, run to the end, Start again shown; test routine deleted). Prod migrated and verified. Merged and live.

## Step 10 — Dashboard (done, PR #14)
- The Raspberry Pi display moved to an optional later step (user). Spec §5 Dashboard approved.
- Dashboard is the first page (Tasks at /tasks): period dropdown (This year default, Last 12 months, All time; remembered on the device); habits (every habit's current/best streak, top 3 most missed, longest current, best ever, oldest); journal current/best streak (written entries only); events created/attended/cancelled; tasks done, quests finished, routine completion rates.
- No database change. Tests: `src/dashboard/stats.test.ts`, `e2e/dashboard.spec.ts`; Tasks tests now open /tasks. Vitest 188, Playwright 244.

## Step 11 — Shared events (done, PR #15)
- Spec approved (user's choices: Resend from an own domain; one merge; calendar file for guests; phone unverified).
- Decided 2026-11-07: buy `myadhdbrain.app` at Porkbun and set up Resend as a **Phase 2 step**. Step 11 queues and logs emails and reaches guests through the one-at-a-time sharing flow.
- Migrations `20261107000000_shared_events.sql` (+ `..000100_invite_recipients_own.sql`): profile settings (findable, share availability, two cancellation messages), `events.cancelled_at`, `event_invites` + private `invite_recipients` (host never learns who has an account), availability rules/exceptions, `outbound_messages` log/queue + `message_optouts`, server functions (search, invite, answer, guest page, messages, cancel, drop out, free/busy, mark shared), `send_outbound` cron (push/ntfy to app users; email/text wait). Dev migrated; `rls_shared_events.sql` passes.
- App: one-time phone step; Account: event settings, availability card, Download my data, privacy/terms links; public privacy, terms and guest answer pages (with .ics download); event editor People (name search, email/phone, contacts, free/busy + suggested times); one-at-a-time share flow (email app / messaging app); invitee view (answer, message, drop out); Cancel and notify with personal messages; calendar styles for invites; dashboard event stats use real answers.
- Tests: `src/events/sharing.test.ts`, `e2e/shared-events.spec.ts`, dashboard stats. Vitest 197, Playwright 270, SQL 12 files.
- Delete my data (user): `delete_my_data()` (migration `20261107000300_delete_my_data.sql`) deletes the ticked parts (checklist, all ticked to start; Vault back to 3 starters; migration `..000400_delete_my_data_parts.sql`), keeps account, settings, availability, invitations received, events with invitees, message log; `profiles.data_reset_at` makes other devices clear and re-download. `rls_delete_my_data.sql` passes. Not run on the preview (it would wipe real dev data); covered by SQL and browser tests.
- PR #15; Deploy Preview 15 checked in Chrome on dev: phone step appears; event with a fake guest; real invite link; guest answered Yes on the public page; Cancel and notify listed the guest with the personal message; emails logged as waiting (not sent); test event deleted. Fixed "at all day" wording. Prod migrated and verified. Merged.

- Phase 2 gains a tags management page (user).

## Feedback round 1 (done, PR #16)
- User feedback, spec approved 2026-11-07: every week / every 2 weeks for habits, routines, repeating priority tasks and events (2-week weeks count from the start date's Sun–Sat week); Capture can add a habit (full form); Inbox renamed Orphans (`/inbox` redirects); streaks removed from the Account page; Journal gets "How to make tomorrow better?" and "Was today better than yesterday?" Yes/No; Dashboard "Days since your worst day" (days in a row answered Yes); star several Vault buckets, each shows on the Dashboard with its 3 newest items.
- Migration `20261107010000_feedback_round_1.sql` (`week_interval`, `on_week()`, events `biweekly`, journal `tomorrow`/`better_than_yesterday`, buckets `starred`, reminders respect every 2 weeks). Dev migrated; `rls_every_two_weeks.sql` passes (14 SQL files).
- Tests: `src/feedback-round-1.test.ts`, `e2e/feedback-round-1.spec.ts`. Vitest 205, Playwright 298.
- Part 2 (user, same PR): journal asks better-than-yesterday before the writing; tomorrow box is the formatted editor; Earlier entries show tags at the top; Vault items have a delete button in the list (confirm).
- Sync fix (phone edits only reached the desktop after reopening the phone): sync when the app comes back into view, save waiting writing and upload when it's hidden, retry queued changes every 30 s (SPEC §7).
- WCAG 2.2 AA (SPEC §2, CLAUDE.md): `e2e/a11y.spec.ts` runs axe on every page and main window in light and dark, plus reflow at 320 px, titles, skip link, focus ring, tap-to-move and page announcements. Fixed everything it and a manual review found (see SPEC §14 2026-11-07).
- Part 3 (user): removed the Journal's Add a task for tomorrow button; focus trapped in every window and returned on close (`src/a11y/focus.ts`, phone menu included); tests prove focus escapes without it.
- Tests: Vitest 205, Playwright 417 (3 skipped, phone-only/desktop-only).

## Dashboard: yesterday (done, PR #17)
- "Do better today than past you did yesterday" at the top of the Dashboard: yesterday's habits kept, routines finished, tasks done (x of y), and each routine's steps done; says so when nothing was scheduled (user's choices, SPEC §5 Dashboard). No database change.
- Tests: `src/feedback-round-1.test.ts` (summary), `e2e/dashboard.spec.ts` (section first, counts, empty); Dashboard passes the axe scan. Vitest 207, Playwright 421.

## Desktop time picker (done, PR #18)
- Spec decision logged: Nuxt UI not adopted; Reka UI piece by piece if needed.
- `TimeInput` (src/components/TimeInput.vue, src/time/parse.ts): type or pick from a 15-minute list on a computer; device picker on touch screens. Replaces all 13 time fields.
- Tests: `src/time/parse.test.ts`; time field tests and an axe scan of the open list in `e2e/a11y.spec.ts`. Vitest 229, Playwright 427 (9 skipped: phone-only/computer-only).

## Post It (done, PR #19)
- New Capture type and Dashboard sticky notes (user's choices: all shown newest first; edit in place, Done with Undo, Make a task, reorder; 4 colors; not in search; in Delete/Download my data). SPEC §4, §5, §8, §14.
- Migration `20261107020000_post_its.sql` (table, RLS, Realtime; `delete_my_data` gains a Post Its part). Dev migrated; `rls_post_its.sql` passes (15 SQL files).
- App: `post_its` sync table (Dexie v8), `src/postits/rules.ts`, store functions, Capture form (editor + color), `PostItBoard` at the top of the Dashboard; RichTextEditor gains `autofocus`.
- Tests: `src/postits/rules.test.ts`, `e2e/post-it.spec.ts`, Delete my data and axe scans updated. Vitest 232, Playwright 445.

## Post It look (done, PR #20)
- Post Its look taped on (tape strip, tilt, shadow); several form a stack showing one at a time with the notes underneath peeking out; Previous/Next, swipe, arrow keys, "2 of 5", never automatic; Move earlier/later replaces dragging; Edit / Make a task / Done sit under the note. Checked in screenshots (light/dark, desktop/phone).
- Tests: `e2e/post-it.spec.ts` (stack, look, swipe, keys, move). Playwright 449.

## Post It swipe fix (done, PR #21)
- Swiping didn't work on a real phone: the browser took the sideways drag as a page gesture and cancelled the touch. The stack now allows only vertical page scrolling (`touch-action: pan-y`), so sideways swipes reach it. The old test faked pointer events; the new one sends real touch input (Chromium touch events) on the phone project, and failed before the fix.
- Then (user): phones lose Previous/Next and get tappable dots (swipe needs a tap alternative, WCAG 2.5.1); Move earlier/later removed everywhere (notes stay newest first; store reorder removed). Playwright 446.

## Post It arrows (done, PR #22)
- Computer: Previous/Next are arrows beside the stack, shown on mouse over or keyboard focus, none past either end (focus moves to the other arrow); "2 of 5" below. Checked in a screenshot. Tests in `e2e/post-it.spec.ts` (hover and focus reveal, position, keyboard).
- Then (user): Done became an X in the note's top right corner (delete, with Undo); Edit became a pencil icon bottom left; Make a task removed (store, rules and tests). Checked in screenshots.
- Then (user): the yesterday block is renamed "How past you did yesterday" and sits left of the Post Its on wide screens (xl, 1280 px+; Dashboard widens to 5xl there); stacked below on narrower screens. Checked in screenshots at 1440 and 1100 px.
- Phone side-scroll fix (user report): favorite bucket cards and the tilted Post Its underneath pushed the Dashboard sideways. Fixed (grid columns can shrink, cards min-w-0, padding round the stack on phones, `overflow-wrap: anywhere` site-wide). New rule (user): test typed text long; `e2e/a11y.spec.ts` now seeds a long sentence, paragraph and unbroken link for every kind of typed text and names the offending element when a page scrolls sideways. Confirmed the test fails without the fix.

## Security sweep (done, PR #23)
- User asked for a sweep of all inputs (entities, injection, other attacks). Audit and fixes recorded in SPEC §8 and §14.
- Migrations `20261107030000_security_limits.sql` (size limits NOT VALID, https-only picture and push addresses, journal tomorrow limit raised) and `..030100_search_people_fix.sql` (the first one's search pattern was an invalid regex and broke search on dev; caught by the SQL checks and fixed with translate()). Dev migrated; 16 SQL files pass.
- App: `public/_headers` (CSP etc., also used by `vite preview` through `build/security-headers.ts`), push allowlist (`src/notifications/pushEndpoints.ts`, used by the app and `send-push`), constant-time secret, `src/security/redirect.ts`, calendar escaping, DOMPurify checkbox fix, input maxlengths, `fitTitle` for long titles.
- Tests: `e2e/security.spec.ts`, `src/security/security.test.ts`, `supabase/tests/rls_security.sql`. Vitest 266, Playwright 463.

## Code review and coding standards (done, PR #24)
- `docs/CODING_STANDARDS.md` (for the user to review and tweak). Templates before scripts in every .vue file; ESLint `vue/block-order` enforces it.
- Shared code: `src/ui/styles.ts` (16 copies of the field style, 5 chip copies, 3 answer-button copies, window and card styles), `src/ui/dates.ts` (5 copies of date formatting), `src/sync/live.ts` (two identical helpers and 14 inline filters), `ConfirmDialog.vue` (9 copied confirmation windows).
- Dead code removed: the Journal preset in Capture (left from the removed Add a task for tomorrow button), the capture `source` option, `newInviteLink`. `needsDecision` is now used by the task row instead of being re-implemented inline. `READ_ONLY_TABLES` is now enforced by the sync engine (it was declared but unused).
- Comments: removed ones that repeated a heading or the code, and who-approved-what notes (the decision log has them).
- Performance: the formatting editor (Tiptap) loads on first use; initial download 702 kB to 373 kB (211 kB to 109 kB compressed).

## Feedback round 2 (done, PR #25)
- User's choices (SPEC §14 2026-11-07): journal save status next to the heading (`SaveStatus.vue`); clearer invite feedback (contact picker results, "To invite (when you save)", ready and shared messages); app checks for updates hourly and on return (the user's phone was on an old version without "Every 2 weeks" for events); Quest page redesign (soft filter chips, compact list, easiest first, 10 per page); reusable `usePagination` + `PageControls.vue`; Vault buckets favorites first then A to Z everywhere (bucket dragging removed); Today's notifications on the Dashboard (5 per page, clear one or all, cleared at midnight).
- Migrations `20261107040000_notifications_today.sql` (notifications table, `record_notification`, `expire_notifications` hourly cron, senders record every reminder and event news) and `..040100_record_notification_fix.sql` (parameter names clashed with columns and broke reminder runs on dev for a few minutes; caught by the SQL checks). Dev migrated; 17 SQL files pass.
- Tests: `src/feedback-round-2.test.ts`, `e2e/feedback-round-2.spec.ts`, `supabase/tests/rls_notifications.sql`; updated Vault, Capture, journal and accessibility tests. Vitest 270, Playwright 477.
- User said yes to remembering people already invited (next section).

## Remembered people (done, PR #26)
- The invite form suggests people I've invited before by email or phone (up to 5, matching name, email or phone; once per person, latest name; not ones already on the event). From my own invitations on the device; no database change. `rememberedPeople` / `matchRemembered` in `src/events/contacts.ts`. Tests: `src/events/remembered.test.ts`, `e2e/feedback-round-2.spec.ts`. Vitest 272, Playwright 479.

## Feedback round 3 (done, PR #27)
- Habits: start date + every week / every 2 weeks / every month (user's choice: by the start date's day); `habit_on()` on the server, `isScheduled`/`onMonthDay` in the app; habit editor and Capture form. Events start at the next whole hour (All day was hiding the time boxes). Tags only on tasks, habits, routines (old links deleted, user's choice); search finds habits and routines. Journal Earlier 3 per page; save status under each box. Focus timer (Pomodoro): `src/focus/timer.ts`, `stores/focus.ts`, `FocusTimer.vue`, design by Claude for the user to react to.
- Migration `20261107050000_round_3.sql`. Dev migrated; 18 SQL files pass.
- Tests: `src/feedback-round-3.test.ts`, `e2e/feedback-round-3.spec.ts`, `supabase/tests/rls_round_3.sql`; tag and Vault tests updated. Vitest 280, Playwright 513.

## Features and Docs pages (done, PR #28)
- Public `/features` (marketing summary of every feature) and `/docs` (how to use each feature, with a Work/Personal tags example). Linked from sign-in, Account and Help in the menu. Standard added: update both with every functionality change (CLAUDE.md, SPEC, coding standards, memory). Tests: `e2e/features-docs.spec.ts`, accessibility scans. Playwright 527.

## Pick from contacts fix (done, PR #29)
- User bug report: on the phone, picking a contact never filled the form. Cause: Android's "back" as the picker closes closed the event window. The event window now ignores "back" while picking and for a second after (`contactPickerOpen` in `src/events/sharing.ts`). One contact fills the boxes ready for Add; several are all added (only the last was kept before); nothing picked says so; messages scroll into view. Tests: `e2e/contact-picker.spec.ts` (stand-in phone picker that hides the page and sends "back"). Vitest 280, Playwright 539. Not yet tried on a real phone.

## Pick from contacts follow-ups (done, PRs #30, #32)
- #30: the app says when the phone closed it while picking (reopens the event) or when no contact arrives within 4 seconds. #32: a test page on the user's phone (draft PR #31, preview only, kept for re-testing) showed Chrome 157 with Samsung's contact list answering an empty list the moment the list opens; the app now says Chrome blocked it. Bug report text given to the user to file with Chrome. Flaky accessibility checks steadied (they opened windows before the page was ready). Seen in tests only, not fixed: opening the Capture window in the first moment after a page loads can let Tab reach the + Capture button behind it.

## Share a contact into My Brain (done, PR #33, then removed)
- Worked once the phone's app registration was refreshed, but the user found it an awful experience; removed in the next change along with Pick from contacts.

## My people (done, PR #34)
- Pick from contacts and sharing a contact in are gone (code, tests, share target back to GET /capture). Guests are typed once; saving the event saves them to **my people** (new `people` table, Dexie v10, synced; same email/phone = same person, new name replaces old). The event's People section lists my people A–Z, 10 per page, filtered by what I type, with Add buttons; already invited or waiting people aren't listed. Account page has a People section to add (duplicates flagged), edit or remove (confirmation). Replaces the remembered-people suggestions. Delete my data has a "Your people" part. Privacy page mentions it.
- Migration `20261108010000_people.sql` (table, RLS, Realtime, one-time import of everyone already invited by email/phone, delete_my_data part). Dev migrated; 19 SQL files pass. Prod: applied right before merge.
- Tests: `src/events/people.test.ts`, `e2e/my-people.spec.ts`, `supabase/tests/rls_people.sql`; delete-my-data and accessibility tests updated. Vitest 284, Playwright 547.

## Contacts window (done, PR #35)
- The People section has a **Contacts** button that opens `ContactsDialog.vue`: my people A–Z, search as you type, Add per person (stays open; Added with Undo; already invited shows Invited), Done. The typing form only adds. Finding My Brain users by name moves to Phase 2 (people need to match first), and with it the availability schedule, free/busy checks, suggested times, and the findable and share-availability settings (screens and client code removed; tables and server functions kept). Docs, Features and Privacy updated.
- Tests: `e2e/my-people.spec.ts` rewritten for the window, Contacts window added to the accessibility scans, availability/name-search tests removed. Vitest 281, Playwright 545.

## Connections, parts 1–5 (done, PR #37)
- Migration `20261108020000_connections.sql`: `connection_requests`, `connections`, `connection_blocks` (functions only, no direct access); `request_connection` (same answer whatever is typed, 20 a day), `incoming_connection_requests`, `sent_connection_requests`, `answer_connection_request` (accept/decline/block), `cancel_connection_request`, `my_connections`, `remove_connection`; `invite_people` now invites only connections in the app (typed addresses of anyone else are guests); Delete my data part. Dev migrated; 20 SQL files pass (`rls_connections.sql`; two older tests now connect their users first). Prod: before merge.
- App: `/connections` page (`ConnectionsView.vue`, `src/events/connections.ts`), link on Account, connections first in the Contacts window ("On My Brain"). Tests: `e2e/connections.spec.ts`, a11y scan. Vitest 281, Playwright 559 (one known journal flake).
- Part 2 (same branch): migration `20261108030000_connect_links.sql` (`connect_links`, code tries; create/list/cancel/preview/use; only hashes stored), `/connect/:token` page, Make a link and Have a code? on the Connections page, return to the link after sign-in. `rls_connect_links.sql`; 21 SQL files pass on dev.
- Part 3 (so far): migration `20261108040000_connect_from_people_and_guests.sql` (`people_with_accounts`, `guest_connect_offer`, `guest_connect_with_host`); Connect buttons on saved people (Account, Contacts window) and on the guest page. `rls_connect_part3.sql`; 22 SQL files pass on dev.
- Part 3 (done): who's going — migration `20261108050000_event_attendees.sql` (`events.show_guests`, `event_invites.visible`, `event_attendees`, `connect_via_event`, `set_event_visibility`); list with Connect in the invitee window, host checkbox. `rls_event_attendees.sql`; 23 SQL files pass on dev.
- Part 4 (done, except "Just this date" for repeating events): migration `20261108060000_guest_links.sql` (link lifetime, `guest_invite.passed`, `guest_claim_status`/`claim_guest_invite`, `link_invites_between` on connect, `event_changed`, 'update' message kind); guest page passed/sign-up/claim/accept-as, host New link (existing `new_invite_link`), Let everyone know. `rls_guest_links.sql`, `e2e/guest-links.spec.ts`; 24 SQL files pass on dev. Found and fixed: saved times (19:00) vs stored (19:00:00) would have asked on every save.
- Part 5 (done): migration `20261108070000_scheduling_for_connections.sql` (`free_busy` only for connections); availability card, share setting, free/busy and suggested times restored from before PR #35, now for connections. `rls_scheduling.sql`; 25 SQL files pass on dev.
- Not built: "Just this date" answers for repeating events; push for connection requests.

## Dev test accounts (done, PR #38)
- `scripts/dev-accounts.mjs` (`npm run dev:accounts`), `scripts/test-flows.mjs` (`npm run test:flows`), shared `scripts/dev-env.mjs` (refuses production). Dev-only password sign-in (`DevSignIn.vue`, `src/auth/devSignIn.ts`, unit test). Waiting on the user: the dev service role key in `.env.local`, and Email sign-in turned on in the dev Supabase project; then run `npm run dev:accounts` and `npm run test:flows`.

## In-app alerts (done, PR #39)
- Bell in the header (top right on desktop) with the count of alerts not yet tapped; alerts list (7 days, newest first, 5 per page, tap = go + seen, ✕, Clear all); banner at the top for alerts sent while the app is open (8 s, pauses on hover/focus). Regardless of device notifications. Replaces the Dashboard's Today's notifications box. User's choices: 7 days, count drops one at a time, 8 s banner.
- Migration `20261108080000_in_app_alerts.sql` (`notifications.read_at`, re-sent reminders count as new, 7-day keep). Dev migrated; 25 SQL files pass (name-search checks now ignore the dev test accounts). Prod: before merge.
- Tests: `e2e/alerts.spec.ts`, Alerts window in the axe scans; the journal better-than-yesterday test steadied. Vitest 285, Playwright 603.

## Navigation: bottom tabs (done, PR #40)
- Phones: bottom tab bar (Tasks, Habits, Calendar, The Vault, More); More opens a bottom panel with the rest (Routines, Journal, Quests, Orphans, Focus timer, Connections, Account, Help). No Menu button. Wide screens: side menu with the four and a More section that opens/closes (remembered, opens on its pages). Dashboard via My Brain. `BottomTabs.vue`, `src/ui/nav.ts`; Capture and the Focus pill sit above the tabs. Tests' `goTo` helper now uses tabs/More.

## Account page tidy-up (done, PR #41)
- Accordion groups (`AccountGroup.vue`, native details/summary): Your profile (open by default), Reminders, Events (settings + availability side by side), People, Your data, Account; open groups remembered per device; page wider; shorter hints. Tests start with all groups open via the fake server (`openAccountGroups`); `e2e/account-layout.spec.ts` checks the real defaults and side-by-side layout. Vitest 285, Playwright 606.

## Install on your phone (Help) — merged PR 114, 2026-11-25
- Help topic Install on your phone, right after Getting around: Android (Chrome ⋮ → Install app) and iPhone (Safari Share → Add to Home Screen) steps. Reminders on your phone points to it.
- Its picture is a drawing, `scripts/help-images/install.html`, rendered by `npm run docs:images` (a `DrawingShot` in `shots.ts`).
- Checked: `/code-review medium` (two nits fixed), `npm run test:all` passed.

## TV app (SPEC §9), merged 2026-11-26 (PR #115)
- **TV app (SPEC §9), stacked branches, one PR at the end (2026-11-26).** Spec on `ccr-0b2a886e-0u40iq`; each step on its own branch, built on the one before.
  - **Step 1, `tv-pairing`:** migrations `20261126010000_tv_pairing.sql` and `20261126020000_tv_pairing_per_caller.sql` (on dev; **not on prod yet**), Paired devices on the Account page and `/pair`, the TV page at `/tv/` (its own Chrome 63 build, pairing screen with QR code, night screen after 15 min).
  - **Step 2, `tv-today`:** `20261126030000_tv_snapshot.sql` and `20261126040000_tv_snapshot_today.sql` (on dev, `test:db` passes; **not on prod yet**). The dashboard: Monthly calendar (‹ › and This month) on the left, Your Day (paged) on the right, refreshed every 30 s; Up next on the night screen. Arrows move focus to the nearest button (`spatial.ts`). Up next's rules now take an Orphans count and "wrote today" (`upNextFrom`), so the TV reads no Orphan or journal text.
  - Step 2 reviewed (`/code-review medium`): fixed today's tasks missing while another month shows, far months refused, the month not rolling over on waking, multi-day event times. Skipped: checking the TV CSS and arrow focus against `modern-web-guidance`.
  - **Step 3, `tv-routines`:** `20261126050000_tv_routines.sql` (on dev, `test:db` passes; **not on prod yet**): tv_snapshot adds routine steps, run-anytime runs and step logs; `tv_save_routine_step` is the TV's one routine write. The Routines strip along the bottom and the full-screen run, sharing the phone's run flow (`useRoutineRun.ts`) and list status (`listing.ts`). Reviewed (`/code-review medium`): fixed Back losing the strip's page, calendar cells clipping items (now 2 a day plus "+N more"), and, in `20261126060000_tv_routines_review.sql` (on dev), a TV that's behind overwriting a step saved on the phone, logs for removed steps, habit days outside the run.
  - **Step 4, `tv-quest`:** `20261126070000_tv_quest.sql`, `20261126080000_tv_quest_review.sql` and `20261126090000_tv_quest_task_notes.sql` (on dev, `test:db` passes; **not on prod yet**). Go on a Quest at the right of the Routines strip opens a popup with the §5 picker: each Pick reads the draw fresh (`tv_quest_draw`), and `tv_save_quest` / `tv_save_draw_task` save the pick and its outcome; Mark done has Undo in place. Reviewed (`/code-review medium`): fixed links in notes that the remote could open (leaving My Brain), a repeated Undo being refused, and an unpaired TV staying on the popup. Then (user): the draw sends task titles only, and a picked task is read in full (`tv_draw_task`) to show its notes.
  - **Step 5, `tv-focus`:** `20261126100000_tv_focus.sql` and `20261126110000_tv_focus_review.sql` (on dev, `test:db` passes; **not on prod yet**). The Focus timer full screen on the TV from a strip button that shows it while minimized; room check-ins by device key; finished sessions count for trophies (user). The room's rules (`focus_room_as`) and check-in schedule (`src/focus/roomCheckIns.ts`) and the chime (`src/focus/chime.ts`) are now shared with the app's timer. Reviewed (`/code-review medium`): fixed a timer saved from before running on the pairing screen of a TV found unpaired at start, and sessions refused when the TV's clock is off (the server stamps them now). Then (user): a minimized timer opens full screen again when the TV would dim, instead of the night screen. Left as on the phone: a timer left running while the TV is off counts the parts that passed.
  - **Step 6, `tv-launcher`:** the `tv-launcher/` folder (Tizen config, icon, README with install steps): a local page that frames `/tv/` and, once the page says it's ready (`src/tv/screen/launcher.ts`), keeps the TV awake all night through Samsung's screen-saver calls (user chose the frame and all night). Only `/tv/*` may be framed (`frame-ancestors 'self' file:` in `public/_headers`). Checked on deploy preview 115: `/tv/` gets only that policy (Netlify replaces the site-wide one), other pages keep `frame-ancestors 'none'`; `X-Frame-Options: DENY` is still sent, so the TV's engine must let frame-ancestors override it.
  - Step 6 reviewed (`/code-review medium`): fixed the launcher restarting a slow page load. To check on the real TV (can't be checked here): the frame isn't refused (Netlify sends one CSP for `/tv/`; Chrome 63 lets frame-ancestors override X-Frame-Options; the launcher's page is a `file:` origin), and the device key survives turning the TV off and on (storage in a frame). Also on the TV: the night screen stays on overnight (the README says to turn off the TV's Auto Power Off).
  - **PR [#115](https://github.com/blargoflatsome/myBrain/pull/115)** (`tv-launcher` into `main`, all six steps). Next: try the launcher on the TV, then merge when the user says (migrations to apply to prod then).
  - Can't be checked here: the real TV (Tizen 5.0), including that a phone camera reads the QR code. The user tries `/tv/` on it from a deploy preview.
  - Open (SPEC §12): whether friends can use it.
  - Merge: `/code-review medium` on the whole branch, Help topic "My Brain on your TV" (picture `help-tv`), migrations 20261126010000 to 20261126110000 applied to prod, `test:all` and `test:db` passed (an iPhone a11y test that stepped the clock every second was switched to jumping to the night screen).

## Date grid hover fix (merged 2026-11-28, branch `date-grid-hover`)
- Moving the mouse over the next or last month's greyed days no longer changes the month shown (it jumped Nov → Dec → Jan while picking tomorrow). SPEC §5 Date fields, DECISIONS 2026-11-28. `/code-review medium`: two minor notes, no change needed; `test:all` passed (907). No Help, pictures or migrations affected.

## Tag tidy-ups, Dashboard Arrange, Up next carousel and habit notes (merged 2026-12-02/03, PRs #124, #125, branch `upnext-carousel`)
- **Up next carousel and habit notes, branch `upnext-carousel` (on top of `dashboard-chips`; not committed):** Up next is a carousel like the Post Its (shared `ArrowCarousel.vue`, SPEC §2 Carousels) instead of Something else and skipping; its title opens the item's editor; a stuck task shows "Still want this?" at the bottom with a red trash can (no Today / Misc. / Cancel). Habits have Notes like tasks (migration `20261202060000_habit_notes`, on dev). Up next and From the Vault share text sizes (bucket name now `text-sm`) (DECISIONS 2026-12-02). `test:quick` passes. Help pictures to retake at merge: the Dashboard and Habits steps.
- **Dashboard side by side, arranged on the page, branch `dashboard-arrange` (on top of `tag-tidy`; not committed):** Up next | From the Vault and Favorite buckets | Important side by side (stacked below 640 px); Arrange turns the Dashboard into tiles to drag above, below or beside (arrow keys and Move up / Move down / Put beside / Own row without dragging), each drop saved; an unchanged layout is saved as null and follows the default, a changed one gets new widgets at the bottom (SPEC §5 Widgets, DECISIONS 2026-12-02). Also: card buttons one small standard (`primaryButtonSmall` / `smallButton`, used by Up next, From the Vault, Orphans, Cheers) and at the card's bottom under a line (`cardActions`); Up next drops "Time for this routine"; From the Vault drops "Still want this?" and Show another, Keep and Delete bring the next; Days since your worst day and Post Its are one widget, the Chalkboard; any widget pairs with any other; dragging shows a drop grid (New row bars, Left / Right halves; full rows none). `test:quick` passes. Help pictures to retake at merge: `home-dashboard`, the Dashboard and Orphans steps.
- **Tag and Tasks tidy-ups, branch `tag-tidy` (not committed):** Tasks page add box removed (+ New task only); Undated shown as **Misc.**; Tags menu Group by tag is a left checkbox with Done on its line; Tags page rows: name opens the window (with Show everything tagged), trash can deletes with Undo; Account: Tags above Pause all streaks (DECISIONS 2026-12-02). `test:quick` passes. Help pictures (Tasks) retaken at merge.
- `upnext-carousel` merge: `/code-review medium` found #tags in habit notes weren't saved (fixed, test in `written-tags.test.ts`); Help names Up next's arrows and habit notes; `help-dashboard`, `home-dashboard`, `help-trophies` retaken; `test:quick` and `test:db` passed; `20261202060000_habit_notes` on prod 2026-12-02.
