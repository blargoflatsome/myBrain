// New routines and routine steps (SPEC §5 Routines), the same from every way in: the app's actions and the assistant
// connector (SPEC §10). Pure: no database. Kept out of rules.ts, which the TV bundle reads and can't take the tag rules.
import type { RoutineRow, RoutineStepRow } from '@/sync/types'
import { clipTitle } from '@/lib/titles'
import { withoutHashTags } from '@/tags/rules'

/** A new routine starts today and runs any time, with no steps yet, until I give it a schedule. */
export function newRoutine(userId: string | undefined, today: string): RoutineRow {
  return { id: crypto.randomUUID(), user_id: userId, title: '', notify_time: null, weekdays: null, start_date: today, deleted_at: null }
}

/**
 * What every saved routine keeps to: a name of at most 500 characters without its #words, weekdays in order, and no
 * reminder when it runs any time (no weekdays).
 */
export function withRoutineRules(routine: RoutineRow): RoutineRow {
  const weekdays = routine.weekdays?.length ? [...routine.weekdays].sort((a, b) => a - b) : null
  return { ...routine, title: withoutHashTags(clipTitle(routine.title)), weekdays, notify_time: weekdays ? routine.notify_time || null : null, week_interval: weekdays ? (routine.week_interval ?? 1) : 1, monthly: weekdays ? !!routine.monthly : false }
}

/** A new step at `position`: my own words, or a habit (its name as it is now). Its stats start `today`. */
export function newRoutineStep(routineId: string, position: number, step: { title: string; habitId?: string | null }, userId: string | undefined, today: string): RoutineStepRow {
  return { id: crypto.randomUUID(), user_id: userId, routine_id: routineId, position, title: clipTitle(step.title), habit_id: step.habitId ?? null, start_date: today, deleted_at: null }
}
