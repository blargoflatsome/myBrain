// Priority reminders in the app (SPEC §5 High-priority tasks and priority habits): which ones are due right now.
// The server sends the notifications; the app shows the full-screen reminder while one is due.
import type { HabitLogRow, HabitPauseRow, HabitRow, ReminderStateRow, TaskRow } from '@/sync/types'
import { dayStatus, isScheduled } from '@/habits/rules'
import { clockIn, deviceTimeZone, todayIn, zonedTime } from '@/time/days'
import { HIGH, isBlocked, unpaused } from '@/tasks/rules'

export const SNOOZE_MINUTES = 10
/** Deadline alerts ring at 9:00 am (SPEC §5 Tasks, Due by), the same as `due_reminders` on the server. */
export const DEADLINE_TIME = '09:00'

export interface DuePriority {
  kind: 'habit' | 'task'
  id: string
  title: string
  description: string | null
  date: string
}

/** Fixed id for an item's reminder state on a day, the same on every device (SPEC §7). */
export function reminderStateId(itemId: string, date: string): string {
  return `${itemId.slice(0, 24)}${date.replaceAll('-', '')}0000`
}

function stateFor(states: ReminderStateRow[], itemId: string, date: string) {
  return states.find((s) => s.item_id === itemId && s.date === date && !s.deleted_at)
}

/**
 * Snoozed reminders wait until the snooze ends; cancelled ones stay away for the day. A cancel from before `since` was
 * for an earlier alert that day (a deadline's, before I set a later reminder), so it doesn't count.
 */
function held(state: ReminderStateRow | undefined, now: Date, since = 0): boolean {
  if (!state) return false
  if (state.cancelled_at && new Date(state.cancelled_at).getTime() >= since) return true
  return !!state.snoozed_until && new Date(state.snoozed_until).getTime() > now.getTime()
}

/** SPEC §5 High-priority tasks: a reminder must be later than now (a task on an earlier day counts as today's). */
export function isLater(date: string, time: string, today: string, nowTime: string): boolean {
  return date > today || time.slice(0, 5) > nowTime
}

/** SPEC §5 High-priority tasks: only a High task with a date keeps a reminder time; otherwise it's cleared. */
export function taskReminder(priority: number, dueDate: string | null, time: string | null | undefined): string | null {
  return priority === HIGH && dueDate && time ? time.slice(0, 5) : null
}

/**
 * Whether a task's new reminder would go off at once: a changed reminder (or date) must be later than now. An unchanged
 * one is fine, so editing a task whose reminder already went off today still saves.
 */
export function reminderInPast(
  next: { due_date: string | null; reminder_time: string | null },
  before: { due_date: string | null; reminder_time?: string | null } | null,
  now: Date = new Date(),
  timeZone = deviceTimeZone(),
): boolean {
  if (!next.reminder_time || !next.due_date) return false
  if (before && before.reminder_time?.slice(0, 5) === next.reminder_time && before.due_date === next.due_date) return false
  const nowTime = clockIn(now.getTime(), timeZone)
  const today = todayIn(timeZone, now)
  return !isLater(next.due_date, next.reminder_time, today, nowTime)
}

/**
 * SPEC §5 High-priority tasks: an open High task with a reminder time is reminded on its day, and each later day while
 * it carries over. A blocked one isn't (§5 Tasks, Blocked). Times are "HH:MM" in my time zone.
 */
export function remindsOn(task: TaskRow, date: string): task is TaskRow & { due_date: string; reminder_time: string } {
  return !task.deleted_at && task.status === 'open' && !isBlocked(task) && task.priority === HIGH && !!task.reminder_time && !!task.due_date && task.due_date <= date
}

/**
 * SPEC §5 Tasks, Due by: on the day of its deadline an open task gets the full-screen reminder, whatever its priority,
 * unless its own reminder rings that day or the deadline was only set after that time. A blocked one gets only the
 * server's ordinary bell.
 */
export function deadlineRingsOn(task: TaskRow, date: string, timeZone: string): boolean {
  if (task.deleted_at || task.status !== 'open' || task.due_by !== date || isBlocked(task) || remindsOn(task, date)) return false
  return !task.due_by_set_at || new Date(task.due_by_set_at).getTime() < zonedTime(date, DEADLINE_TIME, timeZone)
}

/**
 * SPEC §5 Tasks, Due by: saving never sets a deadline alert off at once. A change that stops the task's own reminder from
 * ringing today would let today's deadline alert take its place, so it counts as the deadline being set now.
 */
export function quietDeadline(before: TaskRow | null | undefined, next: TaskRow, now = new Date(), timeZone = deviceTimeZone()): TaskRow {
  const today = todayIn(timeZone, now)
  if (!before || !next.due_by || !remindsOn(before, today) || remindsOn(next, today)) return next
  return { ...next, due_by_set_at: now.toISOString() }
}

/** When a task's full-screen reminder rings on a day (its own, or its deadline's), or null when it has none. */
function ringsAt(task: TaskRow, date: string, timeZone: string): number | null {
  const time = remindsOn(task, date) ? task.reminder_time : deadlineRingsOn(task, date, timeZone) ? DEADLINE_TIME : null
  return time ? zonedTime(date, time, timeZone) : null
}

/** Whether today's full-screen reminder for this task has already had its time, so it would show at once. */
export function todaysAlertGone(task: TaskRow, now: Date, timeZone: string): boolean {
  const rings = ringsAt(task, todayIn(timeZone, now), timeZone)
  return rings !== null && rings <= now.getTime()
}

/** The priority habits and tasks whose full-screen reminder is due right now. */
export function duePriorities(
  habits: HabitRow[],
  habitLogs: HabitLogRow[],
  tasks: TaskRow[],
  states: ReminderStateRow[],
  now: Date,
  timeZone: string,
  pauses: HabitPauseRow[] = [],
): DuePriority[] {
  const today = todayIn(timeZone, now)
  const due: DuePriority[] = []

  for (const h of habits) {
    if (h.deleted_at || !h.is_priority || !h.notify_time || !isScheduled(h, today)) continue
    if (now.getTime() < zonedTime(today, h.notify_time, timeZone)) continue
    // Only while it can still be completed today (not done, timer not run out).
    // Paused habits (SPEC §5 Habits Pause streaks) give no reminder either.
    if (dayStatus(h, today, habitLogs, now, timeZone, pauses) !== 'open') continue
    if (held(stateFor(states, h.id, today), now)) continue
    due.push({ kind: 'habit', id: h.id, title: h.title, description: null, date: today })
  }

  for (const t of unpaused(tasks)) {
    const rings = ringsAt(t, today, timeZone)
    if (rings === null || now.getTime() < rings || held(stateFor(states, t.id, today), now, remindsOn(t, today) ? rings : 0)) continue
    due.push({ kind: 'task', id: t.id, title: t.title, description: t.notes ?? null, date: today })
  }
  return due
}

/** The state row to save for a snooze or cancel (keeps whatever the server already wrote). */
export function snoozeState(
  item: DuePriority,
  existing: ReminderStateRow | undefined,
  userId: string,
  now: Date,
  minutes = SNOOZE_MINUTES,
): ReminderStateRow {
  return {
    ...(existing ?? { id: reminderStateId(item.id, item.date), kind: item.kind, item_id: item.id, date: item.date, deleted_at: null }),
    user_id: userId,
    snoozed_until: new Date(now.getTime() + minutes * 60_000).toISOString(),
  }
}

export function cancelState(item: DuePriority, existing: ReminderStateRow | undefined, userId: string, now: Date): ReminderStateRow {
  return {
    ...(existing ?? { id: reminderStateId(item.id, item.date), kind: item.kind, item_id: item.id, date: item.date, deleted_at: null }),
    user_id: userId,
    cancelled_at: now.toISOString(),
  }
}
