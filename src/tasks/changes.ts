// The whole of a task change that involves sub-tasks (SPEC §5 Tasks, Sub-tasks; docs/rules/code-map.md): rows in, rows to
// save out. The task actions and the assistant connector share it, so completing, reopening, cancelling, deleting and
// re-prioritising a Parent Task carry its sub-tasks the same way from both. The database only refuses what must never be stored.
import type { TaskRow } from '@/sync/types'
import { BLOCKED_REASON_MAX, cancelTask, DEFAULT_PRIORITY, HIGH, isBlocked } from '@/tasks/rules'
import { isSubTask, subtasksOf } from '@/tasks/subtasks'
import { todaysAlertGone, type DuePriority } from '@/reminders/priority'
import { todayIn } from '@/time/days'

const notBlocked = { blocked_at: null, blocked_reason: null }
const reopened = (task: TaskRow): TaskRow => ({ ...task, status: 'open', completed_at: null, cleared_at: null, completed_with_parent: false })

/**
 * Cross an open task off, or a sub-task. A Parent Task also completes its open sub-tasks, in the same moment, marking
 * them `completed_with_parent` so reopening it can tell them from the ones I ticked off myself. Completing the last
 * open sub-task never completes its parent. A block stays on the row, unseen while it's done (`isBlocked`), so reopening
 * brings the task back still blocked (SPEC §5 Tasks, Blocked).
 */
export function completeChange(task: TaskRow, tasks: readonly TaskRow[], now: Date = new Date()): TaskRow[] {
  if (task.status !== 'open') return []
  const steps = isSubTask(task) ? [] : subtasksOf(task.id, tasks).filter((s) => s.status === 'open')
  const done = (t: TaskRow, withParent: boolean): TaskRow => ({ ...t, status: 'done', completed_at: now.toISOString(), completed_with_parent: withParent })
  return [done(task, false), ...steps.map((s) => done(s, true))]
}

/**
 * Put a done task back to open. A Parent Task reopens only the sub-tasks that were completed with it. A sub-task
 * reopens alone ("Mark Incomplete"); when its parent was done, the parent reopens too, with just that step open.
 */
export function reopenChange(task: TaskRow, tasks: readonly TaskRow[]): TaskRow[] {
  if (task.status !== 'done') return []
  if (isSubTask(task)) {
    const parent = tasks.find((t) => t.id === task.parent_id && !t.deleted_at)
    return parent?.status === 'done' ? [reopened(task), reopened(parent)] : [reopened(task)]
  }
  return [reopened(task), ...subtasksOf(task.id, tasks).filter((s) => s.status === 'done' && s.completed_with_parent).map(reopened)]
}

/** Cancel a task; a Parent Task also cancels its open sub-tasks. A sub-task has no Cancel of its own. */
export function cancelChange(task: TaskRow, tasks: readonly TaskRow[]): TaskRow[] {
  if (isSubTask(task)) return []
  return [cancelTask(task), ...subtasksOf(task.id, tasks).filter((s) => s.status === 'open').map(cancelTask)]
}

/**
 * The ids to delete with a task: itself and, for a Parent Task, every sub-task not already deleted (done and
 * cancelled ones too). Pass them to `removeWithUndo` together so Undo brings them all back.
 */
export function deleteIds(task: TaskRow, tasks: readonly TaskRow[]): string[] {
  if (isSubTask(task)) return [task.id]
  return [task.id, ...tasks.filter((t) => t.parent_id === task.id && !t.deleted_at).map((t) => t.id)]
}

/**
 * A Parent Task's new priority, carried to its sub-tasks: a sub-task uses its parent's priority, kept on its own row
 * where reminders read it, and loses its reminder when the parent is no longer High. Empty when the priority is
 * unchanged or the task is a sub-task.
 */
export function priorityChange(before: TaskRow, after: TaskRow, tasks: readonly TaskRow[]): TaskRow[] {
  if (isSubTask(after) || (before.priority ?? DEFAULT_PRIORITY) === (after.priority ?? DEFAULT_PRIORITY)) return []
  const high = (after.priority ?? DEFAULT_PRIORITY) >= HIGH
  return tasks.filter((t) => t.parent_id === after.id && !t.deleted_at).map((s) => ({ ...s, priority: after.priority, reminder_time: high ? s.reminder_time : null }))
}

/** Block an open task or step, or change why it's blocked (SPEC §5 Tasks, Blocked); null when it isn't open. */
export function blockChange(task: TaskRow, reason: string | null | undefined, now: Date = new Date()): TaskRow | null {
  if (task.status !== 'open') return null
  return { ...task, blocked_at: task.blocked_at ?? now.toISOString(), blocked_reason: reason?.trim().slice(0, BLOCKED_REASON_MAX) || null }
}

/**
 * Unblock a task (SPEC §5 Tasks, Blocked): it, and a Parent Task's steps that aren't blocked themselves, move to today when
 * their day has passed, so carry-over starts again. `quiet` is what would ring at once, its time today being gone: save
 * each as cancelled for today (`cancelState`). Empty when it isn't blocked.
 */
export function unblockChange(task: TaskRow, tasks: readonly TaskRow[], now: Date, timeZone: string): { rows: TaskRow[]; quiet: DuePriority[] } {
  if (!isBlocked(task)) return { rows: [], quiet: [] }
  const today = todayIn(timeZone, now)
  const late = (t: TaskRow) => !!t.due_date && t.due_date < today
  const onToday = (t: TaskRow): TaskRow => (late(t) ? { ...t, due_date: today } : t)
  const steps = isSubTask(task) ? [] : subtasksOf(task.id, tasks).filter((s) => s.status === 'open' && !isBlocked(s))
  const back = onToday({ ...task, ...notBlocked })
  return {
    rows: [back, ...steps.filter(late).map(onToday)],
    quiet: [back, ...steps.map(onToday)]
      .filter((t) => todaysAlertGone(t, now, timeZone))
      .map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, description: null, date: today })),
  }
}
