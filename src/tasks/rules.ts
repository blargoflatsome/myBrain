// Task rules (SPEC §5 Tasks): which tasks show on a day, carry-over, priority order.
import type { TaskRow } from '@/sync/types'
import { addDays, daysBetween, todayIn } from '@/time/days'

export const PRIORITIES = [
  { level: 3, key: 'high' },
  { level: 2, key: 'medium' },
  { level: 1, key: 'low' },
] as const
export type PriorityKey = (typeof PRIORITIES)[number]['key']
export const DEFAULT_PRIORITY = 1
/** A High task is a priority task (SPEC §5 High-priority tasks, 2026-11-18). */
export const HIGH = 3

export function priorityKey(level: number | undefined): PriorityKey {
  return PRIORITIES.find((p) => p.level === level)?.key ?? 'low'
}

/** The most a blocked task's reason holds, the same as the database's limit. */
export const BLOCKED_REASON_MAX = 500

/** Whether a task is blocked itself (SPEC §5 Tasks, Blocked). One that's done or cancelled never is. */
export const isBlocked = (task: TaskRow): boolean => task.status === 'open' && !!task.blocked_at

/** The tasks without the paused ones: the blocked, and the open steps of a blocked Parent Task (SPEC §5 Tasks, Blocked). */
export function unpaused(tasks: TaskRow[]): TaskRow[] {
  const blocked = new Set(tasks.filter((t) => !t.deleted_at && isBlocked(t)).map((t) => t.id))
  return tasks.filter((t) => !isBlocked(t) && !(t.status === 'open' && t.parent_id && blocked.has(t.parent_id)))
}

/** The Blocked tab: every task and step blocked itself, the longest blocked first. */
export function blockedTasks(tasks: TaskRow[]): TaskRow[] {
  return tasks.filter((t) => !t.deleted_at && isBlocked(t)).sort((a, b) => a.blocked_at!.localeCompare(b.blocked_at!))
}

/**
 * How many times an open task has carried over: whole days past its due date, counted from today's date
 * (not from a counter that only runs while the app is open). Undated, blocked, done and cancelled tasks never carry over.
 */
export function carryOverCount(task: TaskRow, today: string): number {
  if (task.status !== 'open' || !task.due_date || isBlocked(task)) return 0
  return Math.max(0, daysBetween(task.due_date, today))
}

/** SPEC §5 Tasks, Due by: the early bell rings 3 days before unless I choose otherwise (0: no early bell). */
export const WARN_DAYS_DEFAULT = 3
export const WARN_DAYS = [0, 1, 2, 3, 5, 7, 14] as const

/** From the day before its deadline a task is on Today, whatever day it's planned for (SPEC §5 Tasks, Due by). */
export function deadlineNear(task: TaskRow, day: string): boolean {
  return !!task.due_by && addDays(task.due_by, -1) <= day
}

/** How many days past its deadline an open task is; 0 when it isn't overdue. */
export function overdueDays(task: TaskRow, today: string): number {
  if (task.status !== 'open' || !task.due_by) return 0
  return Math.max(0, daysBetween(task.due_by, today))
}

/** A task that carried over a second time gets Tomorrow, Undated and Cancel task (SPEC §5 Tasks). */
export function needsDecision(task: TaskRow, today: string): boolean {
  return carryOverCount(task, today) >= 2
}

function byPriorityThenAge(a: TaskRow, b: TaskRow) {
  return (b.priority ?? DEFAULT_PRIORITY) - (a.priority ?? DEFAULT_PRIORITY) || (a.created_at ?? '').localeCompare(b.created_at ?? '')
}

/**
 * The day a finished task belongs to: the day it was crossed off, or its due day if that is later. One its deadline had
 * brought to Today stays on the day it was crossed off. Null for a task that was only ever undated.
 */
function doneDay(task: TaskRow, timeZone: string): string | null {
  const completed = task.completed_at ? todayIn(timeZone, new Date(task.completed_at)) : task.due_date
  if (completed && deadlineNear(task, completed)) return completed
  if (!task.due_date || !completed) return task.due_date
  return completed > task.due_date ? completed : task.due_date
}

/**
 * The list for a day. Today's list also holds every open task carried over from earlier days or near its deadline, and a
 * carried-over task crossed off today stays on today. Open tasks come first by priority, then crossed-off
 * ones. Past days show only what was finished then. Deleted, cancelled and paused tasks are hidden.
 */
export function tasksForDay(tasks: TaskRow[], day: string, today: string, timeZone = 'UTC'): TaskRow[] {
  const visible = unpaused(tasks).filter((t) => !t.deleted_at && t.status !== 'cancelled')
  const open = visible.filter(
    (t) => t.status === 'open' && ((t.due_date === day && day >= today) || (day === today && ((!!t.due_date && t.due_date < today) || deadlineNear(t, today)))),
  )
  const done = visible.filter((t) => t.status === 'done' && !t.cleared_at && doneDay(t, timeZone) === day)
  return [...open.sort(byPriorityThenAge), ...done.sort(byPriorityThenAge)]
}

/** Tasks crossed off on a day and then cleared from its list (they still count, SPEC §5 Tasks). */
export function clearedForDay(tasks: TaskRow[], day: string, timeZone = 'UTC'): TaskRow[] {
  return tasks.filter((t) => !t.deleted_at && t.status === 'done' && !!t.cleared_at && doneDay(t, timeZone) === day)
}

/** "Clear crossed-off" (SPEC §5 Tasks): the done tasks in a list, hidden from it but kept for history and stats. */
export function clearDone(list: TaskRow[], now: Date = new Date()): TaskRow[] {
  return list.filter((t) => t.status === 'done' && !t.cleared_at).map((t) => ({ ...t, cleared_at: now.toISOString() }))
}

/**
 * The Undated list: tasks with no due date. They never carry over. An undated sub-task shows only inside its Parent Task,
 * and one whose deadline has brought it to Today shows there instead. Paused ones are in the Blocked tab.
 */
export function undatedTasks(tasks: TaskRow[], today: string, timeZone = 'UTC'): TaskRow[] {
  const onADay = (t: TaskRow) => (t.status === 'open' ? deadlineNear(t, today) : doneDay(t, timeZone) !== null)
  const visible = unpaused(tasks).filter((t) => !t.deleted_at && !t.parent_id && t.status !== 'cancelled' && !t.due_date && !(t.status === 'done' && t.cleared_at) && !onADay(t))
  return [...visible.filter((t) => t.status === 'open').sort(byPriorityThenAge), ...visible.filter((t) => t.status === 'done')]
}

/**
 * The Calendar's Unscheduled list (SPEC §5 Calendar): open tasks with no day. Like the Undated list, without steps or
 * blocked tasks, but one whose deadline has brought it to Today stays: it still has no day on the calendar.
 */
export function unscheduledTasks(tasks: TaskRow[]): TaskRow[] {
  return unpaused(tasks).filter((t) => !t.deleted_at && !t.parent_id && t.status === 'open' && !t.due_date).sort(byPriorityThenAge)
}

/** Completing crosses a task off; tapping again un-crosses it. */
export function toggleDone(task: TaskRow, now: Date = new Date()): TaskRow {
  return task.status === 'done'
    ? { ...task, status: 'open', completed_at: null, cleared_at: null }
    : { ...task, status: 'done', completed_at: now.toISOString() }
}

export function cancelTask(task: TaskRow): TaskRow {
  return { ...task, status: 'cancelled', blocked_at: null, blocked_reason: null }
}

/**
 * The task moved to another day, or to Undated with null; its carry-over starts again from the new day. A reminder
 * needs a date, so moving to Undated clears it (SPEC §5 High-priority tasks).
 */
export function moveTask(task: TaskRow, dueDate: string | null): TaskRow {
  return { ...task, due_date: dueDate, ...(dueDate ? {} : { reminder_time: null }) }
}
