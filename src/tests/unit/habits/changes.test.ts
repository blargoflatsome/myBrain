import { describe, expect, it } from 'vitest'
import type { HabitRow } from '@/sync/types'
import { toggled } from '@/habits/changes'

const NY = 'America/New_York'
const NOW = new Date('2026-11-10T17:00:00Z') // noon in New York
const at = { now: NOW, timeZone: NY, userId: 'me' }

const habit: HabitRow = { id: 'h1', title: 'Stretch', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', current_streak: 8, best_streak: 8, deleted_at: null }

describe('SPEC §5 Habits: a check-in and the streak it leaves', () => {
  it("until my logs have downloaded, a tap still logs today but records no missed days and leaves the streak alone", () => {
    // Nothing here yet: every day since the start would look missed.
    const change = toggled({ habit, logs: [], pauses: [], allHere: false }, at)
    expect(change).toMatchObject({ kind: 'complete', removeLogs: [], streak: null })
    expect(change.saveLogs).toEqual([expect.objectContaining({ date: '2026-11-10', status: 'completed' })])
  })
})
