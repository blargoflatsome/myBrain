// Offline-first sync (SPEC §7): a custom queue on Dexie. See engine.ts.

// Downloaded in this order: the tables that readiness waits on (badges for celebrations, habit logs and pauses for
// misses) come first, so a slow first sync doesn't hold them up (SPEC §5 Celebrations).
export const SYNC_TABLES = [
  'badges',
  'habit_logs',
  'habit_pauses',
  'tasks',
  'vault_buckets',
  'vault_items',
  'vault_shares',
  'vault_stars',
  'vault_comments',
  'vault_comment_likes',
  'quests',
  'inbox',
  'habits',
  'routines',
  'routine_steps',
  'routine_runs',
  'routine_step_logs',
  'reminder_state',
  'journal_entries',
  'events',
  'tags',
  'item_tags',
  'event_invites',
  'availability_rules',
  'availability_exceptions',
  'post_its',
  'notifications',
  'people',
  'quest_logs',
  'activity_log',
  'journal_keys',
  'journal_passkeys',
  'lifetime_tally',
  'daily_quests',
] as const

/** Tables the app only reads: changes go through server functions (SPEC §5 Shared events). */
export const READ_ONLY_TABLES: readonly SyncTable[] = ['event_invites', 'vault_shares', 'lifetime_tally']
export type SyncTable = (typeof SYNC_TABLES)[number]

/** Columns every synced row has (SPEC §4). Timestamps are set by the server. */
export interface BaseRow {
  id: string
  user_id?: string
  created_at?: string
  updated_at?: string
  deleted_at: string | null
}

export interface TaskRow extends BaseRow {
  title: string
  notes?: string | null
  due_date: string | null
  priority?: number
  status: 'open' | 'done' | 'cancelled'
  completed_at?: string | null
  /** Cleared from the list after being crossed off (SPEC §5 Tasks); still counted in stats. */
  cleared_at?: string | null
  source: 'manual' | 'capture' | 'journal'
  /** 'HH:MM' local time: the full-screen reminder, for High tasks with a date only (SPEC §5 High-priority tasks). */
  reminder_time?: string | null
  /** The day it must be done by (SPEC §5 Tasks, Due by), separate from `due_date`, the day it's planned for. */
  due_by?: string | null
  /** Days before the deadline the early bell rings; 0 for none, null for the usual 3. */
  due_by_warn_days?: number | null
  /** When the deadline or its bell was last changed: alerts whose moment had already gone by then never ring. */
  due_by_set_at?: string | null
  /** When it was blocked (SPEC §5 Tasks, Blocked); null when it isn't. Kept while it's done, so reopening brings it back blocked. Read it through `isBlocked` and `unpaused`. */
  blocked_at?: string | null
  /** What a blocked task is waiting on, in my words. */
  blocked_reason?: string | null
  /**
   * The Parent Task this is a sub-task of (SPEC §5 Tasks, Sub-tasks); null for a standalone task or a Parent Task.
   * One level only: a sub-task never has sub-tasks (`src/tasks/subtasks.ts` and a database rule).
   */
  parent_id?: string | null
  /** My order among a Parent Task's open sub-tasks (completed ones follow completion order instead). */
  sort_order?: number
  /** Whether this task or sub-task joins the Random Quest draw (SPEC §5 Random Quest); off unless ticked. */
  include_in_quests?: boolean
  /** A sub-task completed by completing its Parent Task, so reopening the parent reopens only these. */
  completed_with_parent?: boolean
  /** Only on the TV's copy of a scheduled sub-task (`tv_snapshot`), where its Parent Task isn't sent. */
  parent_title?: string | null
}

/** The day's pick for the Dashboard's Daily Quest, one per day so every device shows the same (SPEC §5 Dashboard). */
export interface DailyQuestRow extends BaseRow {
  /** The day, in my time zone. */
  date: string
  kind: 'quest' | 'task' | 'sub_task'
  /** The quest, task or sub-task picked; it may be gone by now. */
  item_id: string
}

/** A notification sent today, for the Dashboard's list (SPEC §5 Dashboard). Written by the server; I can clear it. */
export interface NotificationRow extends BaseRow {
  kind: string
  item_id: string | null
  title: string
  body: string
  /** A page of this app ("/habits"). */
  url: string
  local_date: string
  sent_at: string
  /** When I tapped it (SPEC §6 In-app alerts); null until then. */
  read_at?: string | null
}

export type PostItColor = 'yellow' | 'pink' | 'blue' | 'green'

/** A sticky note at the top of the Dashboard (SPEC §5 Post It). */
export interface PostItRow extends BaseRow {
  /** Formatted HTML, like the journal. */
  body: string
  color: PostItColor
  /** Lowest first; a new note goes in front. */
  position: number
}

/** My people (SPEC §5 Calendar): someone I've invited by email or phone, saved to invite again. */
export interface PersonRow extends BaseRow {
  name: string | null
  email: string | null
  phone: string | null
}

export interface VaultBucketRow extends BaseRow {
  name: string
  position: number
  /** Items can be checked off (SPEC §5 The Vault; on for the Shopping list). */
  checkable?: boolean
  /** Starred: listed by name on the Dashboard. */
  starred?: boolean
  /** Shown read-only to my connections on my profile (SPEC §5 The Vault, Shared Vaults). */
  on_profile?: boolean
  /** My default bucket: listed first, preselected in Capture, where spoken Vault adds go (SPEC §5 The Vault). */
  is_default?: boolean
}

export interface VaultItemRow extends BaseRow {
  bucket_id: string
  title: string
  notes?: string | null
  /** 1-5 stars, optional. */
  rating?: number | null
  /** A web link or a place address, optional. */
  link?: string | null
  /** Checked off, in a checklist bucket. */
  checked?: boolean
  /** Who added it (SPEC §5 Shared Vaults); user_id is always the bucket's owner. Set by the server. */
  added_by?: string | null
  /** Marked with the Important star: first in its bucket, found with Search's Important filter (SPEC §5 The Vault). */
  important?: boolean
  /** When I last kept it from From the Vault or Tidy up, so it waits a while before coming back (SPEC §5). */
  resurfaced_at?: string | null
}

/** A bucket shared with a connection (SPEC §5 Shared Vaults). user_id is the owner; changed only by server functions. */
export interface VaultShareRow extends BaseRow {
  bucket_id: string
  member: string
}

/** My star on a bucket someone shared with me (my own buckets keep theirs on the bucket). */
/** My own choices on a bucket shared with me (SPEC §5 Shared Vaults, Default bucket). */
export interface VaultStarRow extends BaseRow {
  bucket_id: string
  /** Older rows have no value: a row used to mean a star. */
  starred?: boolean
  is_default?: boolean
}

/** A comment on an item in a shared bucket (SPEC §5 The Vault, Comments). user_id is its author. */
export interface VaultCommentRow extends BaseRow {
  item_id: string
  /** The item's bucket; the server keeps it in step when the item moves. */
  bucket_id: string
  /** The comment this replies to (one level only); null for a comment of its own. */
  parent_id: string | null
  body: string
  /** Set by the server, so everyone in the bucket sees who said it. */
  author_name?: string | null
  edited_at?: string | null
}

/** Someone's like on a comment (SPEC §5 The Vault, Comments). */
export interface VaultCommentLikeRow extends BaseRow {
  comment_id: string
  bucket_id: string
  /** Set by the server. */
  liker_name?: string | null
}

export type EventRepeat = 'never' | 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'

/** A personal calendar event (SPEC §5 Calendar and reminders). Local dates and times; no start time = all day. */
export interface EventRow extends BaseRow {
  title: string
  notes?: string | null
  start_date: string
  start_time: string | null
  end_date: string
  end_time: string | null
  repeat: EventRepeat
  /** The last day a repeating event may start on (SPEC §5 Calendar, Dragging); null = it goes on. */
  repeat_until?: string | null
  /** Minutes before the start (all-day events count from 9:00 am); null = no reminder. */
  reminder_minutes: number | null
  /** Set when the creator cancelled it for everyone (SPEC §5 Cancelling). */
  cancelled_at?: string | null
  /** Whether attendees can see who else is going (SPEC §10 Connections); on by default. */
  show_guests?: boolean
  /** SPEC §10 Scheduler: Show me as. Null = timed events busy, all-day events free. */
  show_as?: 'busy' | 'free' | null
}

export type InviteResponse = 'pending' | 'yes' | 'maybe' | 'no' | 'dropped'

/** One person invited to an event. Read-only in the app; changed through server functions. */
export interface EventInviteRow extends BaseRow {
  event_id: string
  host_name?: string | null
  name?: string | null
  email?: string | null
  phone?: string | null
  response: InviteResponse
  /** Whether this attendee shows to the event's other attendees (SPEC §10 Connections). */
  visible?: boolean
  responded_at?: string | null
}

/** A weekly time I'm unavailable (SPEC §5 Availability schedule). */
export interface AvailabilityRuleRow extends BaseRow {
  weekday: number
  start_time: string
  end_time: string
}

/** A one-off change for a date: unavailable (or available) all day or for a time range. */
export interface AvailabilityExceptionRow extends BaseRow {
  date: string
  start_time: string | null
  end_time: string | null
  kind: 'unavailable' | 'available'
  note?: string | null
}

export interface TagRow extends BaseRow {
  name: string
}

/** Tags go on tasks, habits, routines and Vault buckets only (SPEC §5 Global search and tags). */
export type TaggedType = 'task' | 'habit' | 'routine' | 'quest' | 'vault_bucket'

export interface ItemTagRow extends BaseRow {
  tag_id: string
  item_type: TaggedType
  item_id: string
}

export type EnergyLevel = 'ugh' | 'fun' | 'needs_setup' | 'medicated'
export type TimeBucket = '30m' | '2h' | 'half_day' | 'full_day'

export interface QuestRow extends BaseRow {
  title: string
  details?: string | null
  energy_level?: EnergyLevel | null
  time_bucket?: TimeBucket | null
  /** 'done' is no longer used: a done quest goes back to 'open' and its completion is in quest_logs. */
  status: 'open' | 'accepted' | 'done'
  last_picked_at?: string | null
  /** When it was last marked done. */
  completed_at?: string | null
  times_picked?: number
}

/** One time a quest was done (SPEC §5 Random Quest): quests stay in the list, so completions are logged. */
export interface QuestLogRow extends BaseRow {
  quest_id: string
  /** The day it was done, in my time zone. */
  date: string
  completed_at: string
}

/** A badge earned the first time I did something (SPEC §5 Celebrations). One per kind. */
export interface BadgeRow extends BaseRow {
  kind: string
  earned_at: string
  /** SPEC §5 Trophies: the day each level was earned; its length is the level (empty for first-time badges). */
  levels?: string[]
}

export type ActivityKind = 'focus' | 'capture' | 'orphans_cleared' | 'breathe'

/** What the app didn't record before trophies: Focus sessions, captures and emptying Orphans (SPEC §5 Trophies). */
export interface ActivityLogRow extends BaseRow {
  kind: ActivityKind
  at: string
  /** together: someone else was in the focus room during that Focus session (SPEC §5 Trophies Focused together). */
  detail: { minutes?: number; type?: string; together?: boolean }
}

export interface InboxRow extends BaseRow {
  body: string
}

export interface HabitRow extends BaseRow {
  /** Formatted notes (SPEC §5 Habits), like a task's. */
  notes?: string | null
  /** 1 = every week, 2 = every 2 weeks (counted from the week it started). */
  week_interval?: number
  /** Every month on the start date's day of the month (SPEC §5 Habits). */
  monthly?: boolean
  title: string
  /** 'HH:MM' or 'HH:MM:SS' local time; null = no reminder. */
  notify_time?: string | null
  /** Minutes after the notify time to complete it; null = due by midnight. */
  timer_minutes?: number | null
  /** 0 = Sunday ... 6 = Saturday. */
  weekdays: number[]
  /** First day the habit counts, YYYY-MM-DD. */
  start_date: string
  /** Priority habits get the full-screen reminder and slider (SPEC §5). */
  is_priority?: boolean
  current_streak?: number
  best_streak?: number
}

export interface HabitLogRow extends BaseRow {
  habit_id: string
  /** YYYY-MM-DD */
  date: string
  status: 'completed' | 'missed'
  completed_at?: string | null
}

/** Pause all streaks (SPEC §5 Habits): the days it was on; end_date is empty while still paused. */
export interface HabitPauseRow extends BaseRow {
  /** YYYY-MM-DD */
  start_date: string
  end_date: string | null
}

export interface RoutineRow extends BaseRow {
  /** 1 = every week, 2 = every 2 weeks (counted from the week it started). */
  week_interval?: number
  /** Every month on the start date's day, like a habit (weekdays then don't matter). Never with run-anytime. */
  monthly?: boolean
  title: string
  notify_time?: string | null
  /** 0 = Sunday ... 6 = Saturday; null = run anytime (no schedule, no reminder). */
  weekdays: number[] | null
  start_date: string
  /** Not read or written since 2026-12-09 (SPEC §4 routines); a later cleanup drops the column. */
  task_id?: string | null
  /** Written when it's deleted, so it keeps counting toward Routine streak (SPEC §4 Keeping the database small). */
  best_streak?: number | null
}

export interface RoutineStepRow extends BaseRow {
  routine_id: string
  position: number
  /** The step's text; for a habit step, the habit's name when it was added (the habit's current name is shown). */
  title: string
  /** A habit step: completing it completes this habit for the day (SPEC §5 Routines). */
  habit_id?: string | null
  /** The day the step was added; its stats start here. */
  start_date: string
}

export interface RoutineRunRow extends BaseRow {
  routine_id: string
  date: string
  started_at: string
  finished_at?: string | null
}

export interface RoutineStepLogRow extends BaseRow {
  run_id: string
  step_id: string
  status: 'completed' | 'skipped'
  logged_at: string
}

export interface ReminderStateRow extends BaseRow {
  kind: 'habit' | 'routine' | 'task' | 'evening' | 'event'
  item_id: string
  date: string
  snoozed_until?: string | null
  cancelled_at?: string | null
  last_sent_at?: string | null
}

/** The stats added to a journal entry (SPEC §5 Journal). */
export interface JournalStats {
  tasks: { done: number; due: number }
  habits: { kept: number; scheduled: number }
  routines: { id: string; title: string; done: number; total: number }[]
  priority: { title: string; done: boolean }[]
  streaks: { title: string; kind: 'reached' | 'reset'; days: number }[]
  quests: string[]
}

export interface JournalEntryRow extends BaseRow {
  /** 'YYYY-MM-DD', one entry per day. */
  date: string
  body: string
  stats: JournalStats | Record<string, never>
  /** True once the day ended and the stats are frozen. */
  stats_final: boolean
  /** True when the app wrote the entry on my behalf for a missed day. */
  auto: boolean
  /** "How to make tomorrow better?" (formatted HTML like the body; older answers may be plain text). */
  tomorrow?: string
  /** "Was today better than yesterday?" (null = not answered). */
  better_than_yesterday?: boolean | null
  /** Words in the writing, worked out at save and kept readable (SPEC §5 Locking my journal). */
  word_count?: number
  /** Whether the writing has any words, worked out at save and kept readable. */
  has_writing?: boolean
  /** Marked Important, found with Search's Important journals filter (SPEC §5 Journal). Readable when locked. */
  important?: boolean
}

/** My journal key, wrapped by my passphrase and by my recovery key (SPEC §5 Locking my journal). Base64 strings. */
export interface JournalKeyRow extends BaseRow {
  version: number
  kdf_salt: string
  kdf_iterations: number
  key_by_passphrase: string
  recovery_salt: string
  key_by_recovery: string
}

/** A passkey that can unlock my journal: my journal key wrapped by a key from its PRF output. */
export interface JournalPasskeyRow extends BaseRow {
  /** Base64url, as WebAuthn gives it. */
  credential_id: string
  name: string
  prf_salt: string
  wrapped_key: string
}

export interface RowTypes {
  notifications: NotificationRow
  post_its: PostItRow
  people: PersonRow
  quest_logs: QuestLogRow
  daily_quests: DailyQuestRow
  badges: BadgeRow
  activity_log: ActivityLogRow
  tasks: TaskRow
  vault_buckets: VaultBucketRow
  vault_items: VaultItemRow
  vault_shares: VaultShareRow
  vault_stars: VaultStarRow
  vault_comments: VaultCommentRow
  vault_comment_likes: VaultCommentLikeRow
  quests: QuestRow
  inbox: InboxRow
  habits: HabitRow
  habit_logs: HabitLogRow
  habit_pauses: HabitPauseRow
  routines: RoutineRow
  routine_steps: RoutineStepRow
  routine_runs: RoutineRunRow
  routine_step_logs: RoutineStepLogRow
  reminder_state: ReminderStateRow
  journal_entries: JournalEntryRow
  journal_keys: JournalKeyRow
  journal_passkeys: JournalPasskeyRow
  events: EventRow
  tags: TagRow
  item_tags: ItemTagRow
  event_invites: EventInviteRow
  availability_rules: AvailabilityRuleRow
  availability_exceptions: AvailabilityExceptionRow
  lifetime_tally: LifetimeTallyRow
}

/**
 * What rows the server removed for good still count toward my trophies, and up to when it removed them (SPEC §4
 * Keeping the database small). One row, written only by the server.
 */
export interface LifetimeTallyRow extends BaseRow {
  tasks_created: number
  tasks_completed: number
  habits_created: number
  habit_checkins: number
  routines_finished: number
  quests_finished: number
  quest_energies: string[]
  /** Quests finished in each month ("2026-05": 3), for Quests in one month. */
  quest_months: Record<string, number>
  vault_items: number
  vault_buckets: number
  /** Months ('YYYY-MM') a removed cancelled event (or dropped-out invitation) ruled out for Adulting. */
  adulting_cancelled_months: string[]
  best_habit_streak: number
  best_routine_streak: number
  /** Everything deleted before this has been counted (and removed). */
  deleted_before: string | null
  /** Every task finished (done or cancelled) before this has been counted (and removed). */
  finished_before: string | null
}

/** Thrown when the server can't be reached. The change stays queued and is retried later. */
export class NetworkError extends Error {
  constructor(message = 'Network unavailable') {
    super(message)
    this.name = 'NetworkError'
  }
}

/** The server side of sync. Supabase in the app, a fake in tests. */
export interface Remote {
  /** Insert or update one row; returns the row as stored (with server timestamps). */
  upsert<T extends SyncTable>(table: T, row: RowTypes[T]): Promise<RowTypes[T]>
  /** Insert or update several rows of one table in one request; all are stored, or none (the request is refused). */
  upsertMany<T extends SyncTable>(table: T, rows: RowTypes[T][]): Promise<RowTypes[T][]>
  /** Rows changed at or after `since` (all rows when null), oldest first. */
  pullSince<T extends SyncTable>(table: T, since: string | null): Promise<RowTypes[T][]>
  /** Calls back when another device changes a table. Returns an unsubscribe function. */
  subscribe(onChange: (table: SyncTable) => void): () => void
}

export type SyncState = 'synced' | 'syncing' | 'offline' | 'error'
export interface SyncStatus {
  state: SyncState
  pending: number
}
