// SPEC §4 Keeping the database small, Devices match the server: which rows on this device the server has already
// removed and counted in my lifetime tally. Trophies leave them out (the tally counts them) and the device tidy removes
// them, both through this one function, so the two can never disagree.
import type { LifetimeTallyRow, RowTypes } from '@/sync/types'

/** The tables the tally counts, parents before their children. */
export const TALLY_TABLES = [
  'tasks',
  'vault_buckets',
  'vault_items',
  'quests',
  'quest_logs',
  'habits',
  'habit_logs',
  'routines',
  'routine_steps',
  'routine_runs',
  'routine_step_logs',
  'events',
  'event_invites',
  'item_tags',
] as const
export type TallyTable = (typeof TALLY_TABLES)[number]

const before = (at: string | null | undefined, cutoff: string | null) => !!at && !!cutoff && Date.parse(at) < Date.parse(cutoff)

/** The parent a child row goes with when the server removes it. */
function parentOf(table: TallyTable, row: Record<string, unknown>): unknown {
  switch (table) {
    case 'vault_items':
      return row.bucket_id
    case 'quest_logs':
      return row.quest_id
    case 'habit_logs':
      return row.habit_id
    case 'routine_steps':
    case 'routine_runs':
      return row.routine_id
    case 'routine_step_logs':
      return row.run_id
    case 'event_invites':
      return row.event_id
    case 'item_tags':
      return row.item_id
    default:
      return undefined
  }
}

/**
 * Whether the server has removed this row and counted it in my tally: deleted before `deleted_before`, a done or
 * cancelled task finished before `finished_before`, or the child of a parent that is (`parentsCounted`, by id).
 */
export function countedByTally<T extends TallyTable>(table: T, row: RowTypes[T], tally: LifetimeTallyRow | null, parentsCounted: ReadonlySet<string>): boolean {
  if (!tally) return false
  const parent = parentOf(table, row as unknown as Record<string, unknown>)
  if (typeof parent === 'string' && parentsCounted.has(parent)) return true
  const counts = ['tasks', 'vault_buckets', 'vault_items', 'quests', 'habits', 'routines', 'events'].includes(table)
  if (counts && before(row.deleted_at, tally.deleted_before)) return true
  if (table === 'tasks' && !row.deleted_at) {
    const task = row as RowTypes['tasks']
    if (task.status === 'done') return before(task.completed_at, tally.finished_before)
    if (task.status === 'cancelled') return before(task.updated_at, tally.finished_before)
  }
  return false
}

/** The ids of every row here that the tally already holds (parents worked out before their children). */
export function countedIds(tally: LifetimeTallyRow | null, rows: { [T in TallyTable]?: readonly RowTypes[T][] }): Set<string> {
  const counted = new Set<string>()
  if (!tally) return counted
  for (const table of TALLY_TABLES) {
    for (const row of (rows[table] ?? []) as readonly RowTypes[TallyTable][]) {
      if (countedByTally(table, row as never, tally, counted)) counted.add(row.id)
    }
  }
  return counted
}
