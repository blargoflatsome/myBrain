// Reading and writing habits and their logs (SPEC §5 Habits).
import type { HabitLogRow, HabitPauseRow, HabitRow } from '@/sync/types'
import type { ActionContext } from '@/sync/actions'
import { pauseFrom, resumeAfter, toggleAction } from '@/habits/rules'
import { edited, habitGone, refreshed, toggled, type HabitLogChange, type Moment } from '@/habits/changes'
import { habitFrom, type HabitFields } from '@/habits/newHabit'
import { deviceTimeZone, todayIn } from '@/time/days'
import { live } from '@/sync/live'
import { background } from '@/sync/triggers'
import { achieved } from '@/celebrate/bus'
import { saveWrittenTags } from '@/tags/actions'
import { writtenTags } from '@/tags/rules'

/** A new habit as Capture, Orphans or the habit editor gives it: a name, and any settings chosen (the rest are defaults). */
export type HabitDraft = HabitFields & {
  /** Tag names from the editor, saved after the habit. */
  tags?: string[]
}

export function habitActions({ ready, habitsReady }: ActionContext) {
  /** Add a habit (SPEC §5 Habits): every day from today unless chosen otherwise. Returns null when it has no name. */
  async function addHabit(draft: HabitDraft, now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, uid } = ready()
    const { tags, ...fields } = draft
    const row = habitFrom(fields, uid, timeZone, now)
    if (!row) return null
    const saved = await e.save('habits', row)
    await saveWrittenTags(ready, 'habit', saved.id, writtenTags(draft.title, draft.notes), tags)
    return saved
  }

  /**
   * Save a habit as edited (SPEC §5 Habits): the same rules as a new one, except a start date already past is kept.
   * Its streak is worked out again, since changing its days or start changes which days count. With `tags`, those too.
   */
  async function saveHabit(habit: HabitRow, tags?: string[], now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, local } = ready()
    const change = edited(await local.habits.get(habit.id), habit, await historyOf(habit.id), moment(now, timeZone))
    const saved = await e.save('habits', change.habit)
    await saveWrittenTags(ready, 'habit', saved.id, change.tags, tags)
    await saveLogs(change)
    if (change.held) background(refreshHabits([saved], now, timeZone))
    return saved
  }

  /** Delete a habit; any routine step linked to it is removed too (SPEC §5 Routines). */
  async function deleteHabit(id: string, now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, local } = ready()
    // Its best streak is worked out from all its check-ins: fetch them first if this device hasn't yet.
    // If they can't be fetched (offline, server trouble) it is deleted anyway, keeping the best streak it had.
    if (!(await local.meta.get('downloaded:habit_logs'))) await e.pull(['habit_logs']).catch((err: unknown) => console.error(err))
    const history = !!(await local.meta.get('downloaded:habit_logs'))
    // Read after the download, so a change that arrived meanwhile is kept.
    const habit = await local.habits.get(id)
    if (!habit) return
    const gone = habitGone(habit, await local.habit_logs.where('habit_id').equals(id).toArray(), await local.routine_steps.toArray(), { now, timeZone })
    for (const row of gone.habits) await e.save('habits', history ? row : { ...row, best_streak: habit.best_streak })
    for (const row of gone.routine_steps) await e.save('routine_steps', row)
  }

  function moment(now: Date, timeZone: string): Moment {
    return { now, timeZone, userId: ready().uid }
  }

  /** A habit's logs and every pause as this device has them, and whether all of them have downloaded to it. */
  async function historyOf(habitId: string) {
    const { local } = ready()
    const logs: HabitLogRow[] = await local.habit_logs.where('habit_id').equals(habitId).toArray()
    const pauses: HabitPauseRow[] = live(await local.habit_pauses.toArray())
    return { logs, pauses, allHere: habitsReady.value, unchecked: true }
  }

  /** Write a change's logs, and its streak numbers onto the latest copy in one step, so an edit saved meanwhile is kept. */
  async function saveLogs({ saveLogs, removeLogs, streak }: HabitLogChange, habitId?: string) {
    const { engine: e } = ready()
    for (const wrong of removeLogs) await e.remove('habit_logs', wrong.id)
    for (const log of saveLogs) await e.save('habit_logs', log)
    if (habitId && streak) {
      await e.patch('habits', habitId, (fresh) =>
        streak.current !== fresh.current_streak || streak.best !== fresh.best_streak ? { current_streak: streak.current, best_streak: streak.best } : null,
      )
    }
  }

  /** Pause all streaks from today, or end the pause after today (SPEC §5 Habits). */
  async function setStreaksPaused(on: boolean, now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, uid, local } = ready()
    const today = todayIn(timeZone, now)
    const pauses = live(await local.habit_pauses.toArray())
    const change = on ? pauseFrom(pauses, today, uid) : resumeAfter(pauses, today)
    if (change) await e.save('habit_pauses', change)
    await refreshHabits(live(await local.habits.toArray()), now, timeZone)
  }

  /**
   * Write a "missed" log for each scheduled day whose deadline passed, then refresh the cached streak numbers from
   * the logs. Before recording a miss it asks the server for my latest logs, since I may have checked in on another
   * device (SPEC §5 Habits); if the server can't be reached, those habits wait for the next refresh. Safe to run
   * often; it only writes when something changed.
   */
  async function refreshHabits(habits: readonly HabitRow[], now = new Date(), timeZone = deviceTimeZone()) {
    if (!habitsReady.value) return
    const { engine: e, local } = ready()
    const at = moment(now, timeZone)
    const held: HabitRow[] = []
    for (const habit of habits) {
      const change = refreshed({ habit, ...(await historyOf(habit.id)) }, at)
      await saveLogs(change, habit.id)
      if (change.held) held.push(habit)
    }
    if (!held.length) return
    const asked = await e.pull(['habits', 'habit_logs', 'habit_pauses']).catch((err: unknown) => {
      console.error(err)
      return false
    })
    if (!asked) return
    for (const { id } of held) {
      const habit = await local.habits.get(id)
      if (!habit || habit.deleted_at) continue
      await saveLogs(refreshed({ habit, ...(await historyOf(id)), unchecked: false }, at), id)
    }
  }

  /** Complete today's habit, or undo a completion before its deadline. */
  async function toggleHabit(habit: HabitRow, now = new Date(), timeZone = deviceTimeZone()) {
    const change = toggled({ habit, ...(await historyOf(habit.id)) }, moment(now, timeZone))
    await saveLogs(change, habit.id)
    if (change.held) background(refreshHabits([habit], now, timeZone))
    if (change.kind === 'complete') achieved({ kind: 'habit', habit })
    return change.kind
  }

  /** Complete a habit for today if it is still open (never undoes a completion). */
  async function completeHabit(habit: HabitRow, now = new Date(), timeZone = deviceTimeZone()) {
    const { logs, pauses } = await historyOf(habit.id)
    if (toggleAction(habit, todayIn(timeZone, now), logs, now, timeZone, pauses).kind === 'complete') await toggleHabit(habit, now, timeZone)
  }

  return { addHabit, saveHabit, deleteHabit, refreshHabits, toggleHabit, completeHabit, setStreaksPaused }
}
