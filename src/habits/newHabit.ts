// A new habit's row (SPEC §5 Habits), the same from every way in: the app's actions and the assistant connector
// (SPEC §10). Pure: no database. Kept out of rules.ts, which the TV bundle reads and can't take the tag rules.
import type { HabitRow } from '@/sync/types'
import { newHabit, withHabitRules } from '@/habits/rules'
import { withoutHashTags } from '@/tags/rules'

/** A new habit's settings as the habit form, Capture, Orphans or an assistant gives them: a name, and any chosen. */
export type HabitFields = Partial<Omit<HabitRow, 'user_id' | 'current_streak' | 'best_streak' | 'deleted_at' | 'created_at'>> & { title: string }

/** The row for a new habit: every day from today unless chosen otherwise. Null when it has no name. */
export function habitFrom(fields: HabitFields, userId: string, timeZone: string, now = new Date()): HabitRow | null {
  if (!fields.title.trim()) return null
  const base = newHabit(withoutHashTags(fields.title), userId, timeZone, now, fields.id)
  const chosen = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
  return withHabitRules({ ...base, ...chosen, title: base.title, id: base.id, user_id: userId, current_streak: 0, best_streak: 0, deleted_at: null, created_at: now.toISOString() }, base.start_date)
}
