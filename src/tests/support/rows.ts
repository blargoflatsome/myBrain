// Rows for tests to seed. What a test cares about it says; the rest gets the plainest valid value here, in sight. The
// fakes themselves never fill a gap, so a seed the database couldn't hold fails instead of quietly not showing.
import type { EventRow, HabitLogRow, HabitRow, QuestRow, TaskRow } from '@/sync/types'

/** Everything about a row can be chosen; the named fields must be. */
type Fields<Row, Needed extends keyof Row> = Pick<Row, Needed> & Partial<Row>

/** An open, low priority task with no date, added by hand. */
export const taskRow = (fields: Fields<TaskRow, 'id' | 'title'>): TaskRow => ({
  due_date: null, status: 'open', priority: 1, source: 'manual', deleted_at: null, ...fields,
})

/** An every-day habit with no reminder and no streak yet. */
export const habitRow = (fields: Fields<HabitRow, 'id' | 'title' | 'start_date'>): HabitRow => ({
  notify_time: null, timer_minutes: null, weekdays: [0, 1, 2, 3, 4, 5, 6], current_streak: 0, best_streak: 0, deleted_at: null, ...fields,
})

/** A day's check-in at 15:00 UTC, or a missed day, which has no check-in time. */
export const habitLogRow = (fields: Fields<HabitLogRow, 'habit_id' | 'date'>): HabitLogRow => ({
  id: `${fields.habit_id}-${fields.date}`,
  status: 'completed',
  completed_at: fields.status === 'missed' ? null : `${fields.date}T15:00:00Z`,
  deleted_at: null,
  ...fields,
})

/** A one-day, all-day event with no reminder. */
export const eventRow = (fields: Fields<EventRow, 'id' | 'title' | 'start_date'>): EventRow => ({
  start_time: null, end_date: fields.start_date, end_time: null, repeat: 'never', reminder_minutes: null, deleted_at: null, ...fields,
})

/** An open quest nobody has picked yet. */
export const questRow = (fields: Fields<QuestRow, 'id' | 'title'>): QuestRow => ({
  status: 'open', times_picked: 0, deleted_at: null, ...fields,
})
