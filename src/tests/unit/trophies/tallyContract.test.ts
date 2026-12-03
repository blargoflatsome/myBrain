// The lifetime tally contract, device side (SPEC §4 Keeping the database small, Trophies stay right): for each case in
// src/tests/support/tallyCases.json, my trophies come out the same with every row here as with the rows the nightly fold
// keeps plus the tally it adds. The server side of the same cases is src/tests/db/tally_contract.sql.
import { describe, expect, it } from 'vitest'
import cases from '../../support/tallyCases.json'
import { trophyValues, type TrophyHistory } from '@/trophies/rules'
import type { LifetimeTallyRow } from '@/sync/types'

const HISTORY_KEYS = {
  tasks: 'tasks',
  vault_buckets: 'vaultBuckets',
  vault_items: 'vaultItems',
  quests: 'quests',
  quest_logs: 'questLogs',
  habits: 'habits',
  habit_logs: 'habitLogs',
  routines: 'routines',
  routine_runs: 'routineRuns',
  events: 'events',
  event_invites: 'invites',
} as const
type Rows = Record<string, Record<string, unknown>[]>

const empty = (): TrophyHistory => ({
  tasks: [], habits: [], habitLogs: [], routines: [], routineRuns: [], journalEntries: [], quests: [], questLogs: [], vaultItems: [],
  vaultBuckets: [], events: [], invites: [], activity: [], userId: cases.me, accountCreated: null, connections: null, blocks: null, cheers: null, tally: null,
})

/** The history my device would hold with these rows (the server's invite_recipients aren't synced). */
function historyOf(rows: Rows, keep: (id: string) => boolean): TrophyHistory {
  const h = empty() as unknown as Record<string, unknown[]>
  for (const [table, key] of Object.entries(HISTORY_KEYS)) {
    h[key] = (rows[table] ?? []).filter((r) => keep(r.id as string)).map((r) => ({ deleted_at: null, ...r }))
  }
  return h as unknown as TrophyHistory
}

function tallyOf(added: Partial<LifetimeTallyRow>): LifetimeTallyRow {
  return {
    id: 'tally', tasks_created: 0, tasks_completed: 0, habits_created: 0, habit_checkins: 0, routines_finished: 0, quests_finished: 0,
    quest_energies: [], quest_months: {}, vault_items: 0, vault_buckets: 0, adulting_cancelled_months: [], best_habit_streak: 0, best_routine_streak: 0,
    ...added, deleted_before: cases.cutoffs.deleted, finished_before: cases.cutoffs.finished, deleted_at: null,
  }
}

describe('SPEC §4 Keeping the database small: trophies stay right when the nightly tidy removes rows (tally contract)', () => {
  const now = new Date(cases.now)
  const values = (h: TrophyHistory) => trophyValues(h, now, 'America/New_York')

  it.each(cases.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const rows = c.rows as unknown as Rows
    const removed = new Set(c.removed)
    const tally = tallyOf(c.tally as Partial<LifetimeTallyRow>)
    const before = values(historyOf(rows, () => true))
    // After the fold: the kept rows plus the tally. While the device still holds the removed rows: they count once.
    expect(values({ ...historyOf(rows, (id) => !removed.has(id)), tally })).toEqual(before)
    expect(values({ ...historyOf(rows, () => true), tally })).toEqual(before)
  })
})
