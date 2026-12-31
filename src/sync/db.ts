import Dexie, { type Table } from 'dexie'
import type { RowTypes, SyncTable } from './types'
import { live } from './live'

export interface OutboxEntry {
  seq?: number
  table: SyncTable
  rowId: string
  row: RowTypes[SyncTable]
  /** Set when the server refused the change for a reason other than the network. */
  error?: string
}

export interface MetaEntry {
  key: string
  value: string
}

/** Keys kept on this device only, never synced (SPEC §5 Locking my journal). */
export interface SecretEntry {
  key: string
  /** The journal_keys row this key belongs to, so a key from an earlier lock is never used. */
  keyRowId: string
  /** Non-exportable: the page can use it but never read its bytes. */
  value: CryptoKey
}

/** The on-device copy of the user's data plus the queue of changes waiting to upload (SPEC §7). */
export class LocalDb extends Dexie {
  tasks!: Table<RowTypes['tasks'], string>
  vault_buckets!: Table<RowTypes['vault_buckets'], string>
  vault_items!: Table<RowTypes['vault_items'], string>
  vault_shares!: Table<RowTypes['vault_shares'], string>
  vault_stars!: Table<RowTypes['vault_stars'], string>
  vault_comments!: Table<RowTypes['vault_comments'], string>
  vault_comment_likes!: Table<RowTypes['vault_comment_likes'], string>
  quests!: Table<RowTypes['quests'], string>
  inbox!: Table<RowTypes['inbox'], string>
  habits!: Table<RowTypes['habits'], string>
  habit_logs!: Table<RowTypes['habit_logs'], string>
  routines!: Table<RowTypes['routines'], string>
  routine_steps!: Table<RowTypes['routine_steps'], string>
  routine_runs!: Table<RowTypes['routine_runs'], string>
  routine_step_logs!: Table<RowTypes['routine_step_logs'], string>
  quest_logs!: Table<RowTypes['quest_logs'], string>
  badges!: Table<RowTypes['badges'], string>
  habit_pauses!: Table<RowTypes['habit_pauses'], string>
  activity_log!: Table<RowTypes['activity_log'], string>
  reminder_state!: Table<RowTypes['reminder_state'], string>
  journal_entries!: Table<RowTypes['journal_entries'], string>
  events!: Table<RowTypes['events'], string>
  tags!: Table<RowTypes['tags'], string>
  item_tags!: Table<RowTypes['item_tags'], string>
  event_invites!: Table<RowTypes['event_invites'], string>
  availability_rules!: Table<RowTypes['availability_rules'], string>
  availability_exceptions!: Table<RowTypes['availability_exceptions'], string>
  post_its!: Table<RowTypes['post_its'], string>
  people!: Table<RowTypes['people'], string>
  notifications!: Table<RowTypes['notifications'], string>
  journal_keys!: Table<RowTypes['journal_keys'], string>
  journal_passkeys!: Table<RowTypes['journal_passkeys'], string>
  lifetime_tally!: Table<RowTypes['lifetime_tally'], string>
  daily_quests!: Table<RowTypes['daily_quests'], string>
  secrets!: Table<SecretEntry, string>
  outbox!: Table<OutboxEntry, number>
  meta!: Table<MetaEntry, string>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      tasks: 'id, updated_at, due_date, status',
      vault_buckets: 'id, updated_at, position',
      vault_items: 'id, updated_at, bucket_id',
      quests: 'id, updated_at',
      inbox: 'id, updated_at',
      outbox: '++seq, table, rowId',
      meta: 'key',
    })
    // Habits and their daily logs.
    this.version(2).stores({
      habits: 'id, updated_at',
      habit_logs: 'id, updated_at, habit_id, date',
    })
    // Routines, their steps, daily runs and step logs.
    this.version(3).stores({
      routines: 'id, updated_at',
      routine_steps: 'id, updated_at, routine_id',
      routine_runs: 'id, updated_at, routine_id, date',
      routine_step_logs: 'id, updated_at, run_id, step_id',
    })
    // Priority tasks, their daily completions, and per-day reminder state (snooze / cancel).
    this.version(4).stores({
      priority_tasks: 'id, updated_at',
      priority_task_logs: 'id, updated_at, task_id, date',
      reminder_state: 'id, updated_at, item_id, date',
    })
    // Journal entries, one per day.
    this.version(5).stores({
      journal_entries: 'id, updated_at, date',
    })
    // Personal events, tags, and which items carry which tags.
    this.version(6).stores({
      events: 'id, updated_at, start_date',
      tags: 'id, updated_at',
      item_tags: 'id, updated_at, item_id, tag_id',
    })
    // Invitations (read-only here) and my availability.
    this.version(7).stores({
      event_invites: 'id, updated_at, event_id',
      availability_rules: 'id, updated_at',
      availability_exceptions: 'id, updated_at, date',
    })
    // Post Its on the Dashboard.
    this.version(8).stores({
      post_its: 'id, updated_at, position',
    })
    // Today's notifications on the Dashboard.
    this.version(9).stores({
      notifications: 'id, updated_at, local_date',
    })
    // My people: guests saved to invite again.
    this.version(10).stores({
      people: 'id, updated_at',
    })
    // Quests can be done again and again: each completion is logged.
    this.version(11).stores({
      quest_logs: 'id, updated_at, quest_id, date',
    })
    // Badges earned (SPEC §5 Celebrations).
    this.version(12).stores({
      badges: 'id, updated_at, kind',
    })
    // What trophies need that wasn't recorded before (SPEC §5 Trophies).
    this.version(13).stores({
      activity_log: 'id, updated_at, kind',
    })
    // Pause all streaks (SPEC §5 Habits).
    this.version(14).stores({
      habit_pauses: 'id, updated_at',
    })
    // Private habits were removed and the server dropped habits.is_private (2026-11-12): take it off this device's
    // copies and waiting uploads, or an upload would name a column that no longer exists and be refused every time.
    this.version(15).stores({}).upgrade(async (tx) => {
      await tx.table('habits').toCollection().modify((row: Record<string, unknown>) => void delete row.is_private)
      await tx.table('outbox').where('table').equals('habits').modify((entry: { row: Record<string, unknown> }) => void delete entry.row.is_private)
    })
    // Locking my journal (SPEC §5): the wrapped keys (synced) and this device's unlocked key (never synced).
    this.version(16).stores({
      journal_keys: 'id, updated_at',
      journal_passkeys: 'id, updated_at',
      secrets: 'key',
    })
    // Priority tasks were merged into High tasks and their tables dropped on the server (SPEC §5, 2026-11-18): remove
    // them here, with their waiting uploads and reminder states, so nothing tries to upload to a table that's gone.
    this.version(17)
      .stores({ priority_tasks: null, priority_task_logs: null })
      .upgrade(async (tx) => {
        await tx.table('outbox').where('table').anyOf('priority_tasks', 'priority_task_logs').delete()
        await tx.table('reminder_state').filter((row: { kind: string }) => row.kind === 'priority_task').delete()
        await tx.table('outbox').where('table').equals('reminder_state').filter((entry: { row: { kind: string } }) => entry.row.kind === 'priority_task').delete()
      })
    // Shared Vaults (SPEC §5 The Vault): who a bucket is shared with, and my stars on buckets shared with me.
    this.version(18).stores({
      vault_shares: 'id, updated_at, bucket_id',
      vault_stars: 'id, updated_at, bucket_id',
    })
    // Tags went to tasks, habits and routines only (2026-11-07), and the server deleted the other links outright, so
    // devices never heard. Remove them here, with their waiting uploads: renaming or merging a tag moved them to the
    // other tag, and the server refused that upload on every retry ("1 waiting to sync" for good).
    this.version(19)
      .stores({})
      .upgrade(async (tx) => {
        const tagged = ['task', 'habit', 'routine']
        await tx.table('item_tags').filter((row: { item_type: string }) => !tagged.includes(row.item_type)).delete()
        await tx.table('outbox').where('table').equals('item_tags').filter((entry: { row: { item_type: string } }) => !tagged.includes(entry.row.item_type)).delete()
      })
    // What removed rows still count toward trophies (SPEC §4 Keeping the database small). Read only.
    this.version(20).stores({ lifetime_tally: 'id, updated_at' })
    // Sub-tasks (SPEC §5 Tasks) and the Daily Quest pick (SPEC §5 Dashboard).
    this.version(21).stores({ tasks: 'id, updated_at, due_date, status, parent_id', daily_quests: 'id, updated_at, date' })
    // Comments on items in shared buckets, and their likes (SPEC §5 The Vault, Comments).
    this.version(22).stores({
      vault_comments: 'id, updated_at, item_id, bucket_id',
      vault_comment_likes: 'id, updated_at, comment_id, bucket_id',
    })
  }

  rows<T extends SyncTable>(table: T): Table<RowTypes[T], string> {
    return this.table(table) as Table<RowTypes[T], string>
  }
}

/**
 * Deleted rows are hidden unless a reader asks for them by name (docs/rules/database.md): `true` for every table read, or
 * the keys of the ones that need them (trophy history counts deleted tasks; day stats name deleted quests).
 */
export interface ReadOptions<K extends string = string> {
  includeDeleted?: boolean | readonly K[]
}

/** Every row of several tables, read at the same time: `{ habitLogs: 'habit_logs' }` gives `{ habitLogs: [...] }`. */
export async function readTables<M extends Record<string, SyncTable>>(
  db: LocalDb,
  tables: M,
  { includeDeleted = false }: ReadOptions<keyof M & string> = {},
): Promise<{ [K in keyof M]: RowTypes[M[K]][] }> {
  const keys = Object.keys(tables) as (keyof M & string)[]
  const rows = await Promise.all(keys.map((k) => db.rows(tables[k]!).toArray()))
  const keep = (k: keyof M & string) => includeDeleted === true || (Array.isArray(includeDeleted) && includeDeleted.includes(k))
  return Object.fromEntries(keys.map((k, i) => [k, keep(k) ? rows[i] : live(rows[i]!)])) as { [K in keyof M]: RowTypes[M[K]][] }
}

/** One row by id; a deleted row reads as not found unless asked for. */
export function getRow<T extends SyncTable>(db: LocalDb, table: T, id: string, { includeDeleted = false }: ReadOptions = {}): Promise<RowTypes[T] | null> {
  return db.rows(table).get(id).then((row) => (row && (includeDeleted || !row.deleted_at) ? row : null))
}
