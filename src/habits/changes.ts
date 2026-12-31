// SPEC §5 Habits: the whole of each habit change, as rows to save. The app's actions and the assistant connector
// (SPEC §10) both read rows in, call one of these and save what comes back, so a rule here reaches both.
import type { HabitLogRow, HabitPauseRow, HabitRow, RoutineStepRow } from '@/sync/types'
import { habitRefresh, logIdFor, toggleAction, withHabitRules } from '@/habits/rules'
import { todayIn } from '@/time/days'
import { bestHabitStreak, completedSet } from '@/trophies/rules'
import { withoutHashTags, writtenTags } from '@/tags/rules'

/** A habit and what its streak is worked out from. */
export interface HabitHistory {
  habit: HabitRow
  logs: readonly HabitLogRow[]
  pauses: readonly HabitPauseRow[]
  /**
   * Whether every log and pause of mine is here. Until they are (the app before they've downloaded), missed days and
   * streaks are left alone, since a log not yet here would look like a missed day.
   */
  allHere: boolean
  /**
   * The server hasn't just been asked for my logs, so a day with nothing logged may have been checked in on another
   * device. A change that would record a missed day then leaves misses and the streak alone, and says so (`held`).
   */
  unchecked?: boolean
}

/** Who is changing it, and when. */
export interface Moment {
  now: Date
  timeZone: string
  userId: string
}

/** The logs a change writes and the streak it leaves. */
export interface HabitLogChange {
  saveLogs: HabitLogRow[]
  removeLogs: HabitLogRow[]
  /** The streak worked out again (`changed`: it differs from the habit's numbers); null until all logs are here. */
  streak: { current: number; best: number; changed: boolean } | null
  /** There are missed days to record, once the server has been asked for my latest logs. */
  held?: boolean
}

/** Missed days recorded, wrong misses taken back and the streak worked out again (safe to run often). */
export function refreshed(h: HabitHistory, at: Moment): HabitLogChange {
  if (!h.allHere) return { saveLogs: [], removeLogs: [], streak: null }
  const { add, remove, current, best } = habitRefresh(h.habit, h.logs, at.now, at.timeZone, h.pauses, at.userId)
  if (h.unchecked && add.length) return { saveLogs: [], removeLogs: remove, streak: null, held: true }
  return { saveLogs: add, removeLogs: remove, streak: { current, best, changed: current !== h.habit.current_streak || best !== h.habit.best_streak } }
}

/** Tapping a habit today: completes it, or undoes a completion before its deadline, then refreshes the streak. */
export function toggled(h: HabitHistory, at: Moment): HabitLogChange & { kind: ReturnType<typeof toggleAction>['kind'] } {
  const date = todayIn(at.timeZone, at.now)
  const action = toggleAction(h.habit, date, h.logs, at.now, at.timeZone, h.pauses)
  const saveLogs: HabitLogRow[] = []
  const removeLogs: HabitLogRow[] = []
  if (action.kind === 'complete') {
    saveLogs.push({ id: logIdFor(h.habit.id, date), user_id: at.userId, habit_id: h.habit.id, date, status: 'completed', completed_at: at.now.toISOString(), deleted_at: null })
  } else if (action.kind === 'undo') {
    removeLogs.push(action.log)
  }
  const changed = new Set([...saveLogs, ...removeLogs].map((l) => l.id))
  const logs = [...h.logs.filter((l) => !changed.has(l.id)), ...saveLogs]
  const r = refreshed({ ...h, logs }, at)
  return { ...r, kind: action.kind, saveLogs: [...saveLogs, ...r.saveLogs], removeLogs: [...removeLogs, ...r.removeLogs] }
}

/**
 * A habit as edited: the same rules as a new one, except a start date already past is kept, and its streak worked out
 * again (its days, start or reminder change which days count). `edited.title` is as written, #words and all; only
 * words written in this edit become tags, so saving a habit never brings back a tag I deleted.
 */
export function edited(before: HabitRow | undefined, edited: HabitRow, h: Omit<HabitHistory, 'habit'>, at: Moment): HabitLogChange & { habit: HabitRow; tags: string[] } {
  const today = todayIn(at.timeZone, at.now)
  const earliest = before && before.start_date < today ? before.start_date : today
  const habit = withHabitRules({ ...edited, user_id: at.userId, title: withoutHashTags(edited.title) }, earliest)
  const rewritten = !before || before.title !== edited.title || (before.notes ?? '') !== (edited.notes ?? '')
  const r = refreshed({ ...h, habit }, at)
  const streak = r.streak ? { current_streak: r.streak.current, best_streak: r.streak.best } : {}
  return { ...r, habit: { ...habit, ...streak }, tags: rewritten ? writtenTags(edited.title, edited.notes) : [] }
}

/**
 * Everything deleting a habit saves (SPEC §5 Routines, §4 Keeping the database small): the habit, keeping its best
 * streak as the trophy rules work it out (it goes on counting toward Habit streak, and the lifetime tally keeps it after
 * the server removes it), and any routine step that is this habit, removed too.
 */
export function habitGone(
  habit: HabitRow,
  logs: readonly HabitLogRow[],
  steps: readonly RoutineStepRow[],
  at: Pick<Moment, 'now' | 'timeZone'>,
): { habits: HabitRow[]; routine_steps: RoutineStepRow[] } {
  const deletedAt = at.now.toISOString()
  const best = bestHabitStreak(habit, completedSet(logs.filter((l) => l.habit_id === habit.id)), todayIn(at.timeZone, at.now))
  return {
    habits: [{ ...habit, best_streak: best, deleted_at: deletedAt }],
    routine_steps: steps.filter((s) => s.habit_id === habit.id && !s.deleted_at).map((s) => ({ ...s, deleted_at: deletedAt })),
  }
}
