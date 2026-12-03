// Reading and writing routines, their steps and runs (SPEC §5 Routines).
import type { HabitRow, RoutineRow, RoutineStepRow } from '@/sync/types'
import { saveWrittenTags } from '@/tags/actions'
import { hashTagsIn } from '@/tags/rules'
import { newRoutine as buildRoutine, newRoutineStep, withRoutineRules } from '@/routines/newRoutine'
import type { ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { activeSteps, completeSkipped, currentRun, habitDoneStepIds, recordStep, resumableRun, stepsForDay, takesDayId } from '@/routines/rules'
import { deviceTimeZone, todayIn } from '@/time/days'
import { achieved } from '@/celebrate/bus'
import { routineGone } from '@/routines/changes'

export function routineActions({ ready }: ActionContext, completeHabit: (habit: HabitRow, now: Date) => Promise<void>) {
  /** A new routine (SPEC §5 Routines): starts today, runs any time, no steps yet. */
  const newRoutine = (userId: string | null) => buildRoutine(userId ?? undefined, todayIn(deviceTimeZone()))

  /**
   * Save a routine and its ordered steps. Steps keep their ids so history stays attached; steps no longer in the
   * list are soft-deleted (their history is kept, SPEC §5 Routines).
   */
  /** Save a routine and its steps; with `tags` (from the editor), its tags too, after it. */
  async function saveRoutine(routine: RoutineRow, steps: { id?: string; title: string; habitId?: string | null }[], tags?: string[]) {
    const { engine: e, uid, local } = ready()
    const before = await local.routines.get(routine.id)
    await e.save('routines', withRoutineRules({ ...routine, user_id: uid }))
    await saveWrittenTags(ready, 'routine', routine.id, before?.title === routine.title ? [] : hashTagsIn(routine.title), tags)
    const existing = activeSteps(await local.routine_steps.where('routine_id').equals(routine.id).toArray(), routine.id)
    const keep = new Set<string>()
    const today = todayIn(deviceTimeZone())
    for (const [position, s] of steps.entries()) {
      if (!s.title.trim()) continue
      const before = s.id ? existing.find((x) => x.id === s.id) : undefined
      const habitId = s.habitId ?? null
      const row: RoutineStepRow = before
        ? { ...before, title: s.title.trim(), position, habit_id: habitId }
        : newRoutineStep(routine.id, position, { title: s.title, habitId }, uid, today)
      keep.add(row.id)
      if (!before || before.title !== row.title || before.position !== row.position || (before.habit_id ?? null) !== habitId) {
        await e.save('routine_steps', row)
      }
    }
    await e.removeMany('routine_steps', existing.filter((old) => !keep.has(old.id)).map((old) => old.id))
  }

  /** Delete a routine; it keeps its best streak for Routine streak (SPEC §4 Keeping the database small). */
  async function deleteRoutine(id: string, now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, local } = ready()
    // Its best streak is worked out from all its runs: fetch them first if this device hasn't yet.
    // If they can't be fetched (offline, server trouble) it is deleted anyway, keeping the best streak it had.
    if (!(await local.meta.get('downloaded:routine_runs'))) await e.pull(['routine_runs']).catch((err: unknown) => console.error(err))
    const history = !!(await local.meta.get('downloaded:routine_runs'))
    // Read after the download, so a change that arrived meanwhile is kept.
    const routine = await local.routines.get(id)
    if (!routine) return
    const gone = routineGone(routine, await local.routine_runs.where('routine_id').equals(id).toArray(), { now, timeZone })
    for (const row of gone.routines) await e.save('routines', history ? row : { ...row, best_streak: routine.best_streak })
  }

  /** Press Skip or Completed on the routine's current step for today. */
  async function recordRoutineStep(routine: RoutineRow, status: 'completed' | 'skipped', now = new Date()) {
    const { engine: e, uid, local } = ready()
    const date = todayIn(deviceTimeZone(), now)
    const habits = await local.habits.toArray()
    const steps = stepsForDay(activeSteps(await local.routine_steps.where('routine_id').equals(routine.id).toArray(), routine.id), habits, date)
    const runs = await local.routine_runs.where('routine_id').equals(routine.id).toArray()
    const run = currentRun(routine, runs, date)
    const logs = run ? await local.routine_step_logs.where('run_id').equals(run.id).toArray() : []
    const habitDone = habitDoneStepIds(steps, await local.habit_logs.toArray(), date)
    const action = recordStep(routine, steps, run, logs, status, date, uid, now, habitDone, undefined, takesDayId(routine, runs, date))
    if (!action) return null
    if (action.run) await e.save('routine_runs', action.run)
    for (const log of action.logs) await e.save('routine_step_logs', log)
    if (action.finish) await e.save('routine_runs', action.finish)
    if (status === 'completed' || action.finish) achieved({ kind: 'step', finished: !!action.finish })
    // A completed habit step completes the habit for the day too (one tick counts for both).
    if (action.completeHabitId) {
      const habit = habits.find((h) => h.id === action.completeHabitId && !h.deleted_at)
      if (habit) await completeHabit(habit, now)
    }
    return action
  }

  /** Resume: press Completed on a step skipped in the routine's finished run (SPEC §5 Routines). */
  async function completeSkippedStep(routine: RoutineRow, stepId: string, now = new Date()) {
    const { engine: e, local } = ready()
    const date = todayIn(deviceTimeZone(), now)
    const run = resumableRun(routine, await local.routine_runs.where('routine_id').equals(routine.id).toArray(), date)
    if (!run) return null
    const logs = await local.routine_step_logs.where('run_id').equals(run.id).toArray()
    const log = completeSkipped(logs, run, stepId, now)
    if (!log) return null
    await e.save('routine_step_logs', log)
    const left = logs.filter((l) => !l.deleted_at && l.status === 'skipped' && l.step_id !== stepId).length
    achieved({ kind: 'step', finished: left === 0 })
    const step = await getRow(local, 'routine_steps', stepId)
    const habit = step?.habit_id ? await getRow(local, 'habits', step.habit_id) : null
    if (habit) await completeHabit(habit, now)
    return log
  }

  return { newRoutine, saveRoutine, deleteRoutine, recordRoutineStep, completeSkippedStep }
}
