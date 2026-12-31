// A new task's row (SPEC §5 Tasks), the same from every way in: the app's actions and the assistant connector
// (SPEC §10). Pure: no database, so the connector's server code can use it.
import type { TaskRow } from '@/sync/types'
import { DEFAULT_PRIORITY, WARN_DAYS_DEFAULT } from '@/tasks/rules'
import { reminderInPast, taskReminder } from '@/reminders/priority'
import { clipTitle } from '@/lib/titles'
import { withoutHashTags } from '@/tags/rules'
import { deviceTimeZone } from '@/time/days'

/** A new task as Capture, Orphans, the Tasks page, the task editor or an assistant gives it. */
export type TaskDraft = Partial<Pick<TaskRow, 'id' | 'notes' | 'due_date' | 'priority' | 'reminder_time' | 'include_in_quests' | 'due_by' | 'due_by_warn_days'>> & {
  title: string
  /** Where it was added: Capture (and Orphans, and an assistant) or the Tasks page. */
  source: 'capture' | 'manual'
  /** Tag names from the editor, saved after the task. */
  tags?: string[]
}

/**
 * The reminder time a new or edited task keeps (only a High task with a date has one), or 'past' when that moment
 * has already gone in my time zone: saving never sets a reminder off at once (SPEC §5 High-priority tasks). An unchanged reminder is fine.
 */
export function checkedReminder(
  next: { priority?: number; due_date?: string | null; reminder_time?: string | null },
  before: TaskRow | null,
  now = new Date(),
  timeZone = deviceTimeZone(),
): string | null | 'past' {
  const due_date = next.due_date || null
  const reminder_time = taskReminder(next.priority ?? DEFAULT_PRIORITY, due_date, next.reminder_time)
  return reminderInPast({ due_date, reminder_time }, before, now, timeZone) ? 'past' : reminder_time
}

/**
 * The deadline a new or edited task keeps (SPEC §5 Tasks, Due by). A changed one notes when it was set, so an alert whose
 * moment has already gone doesn't ring at once.
 */
export function deadlineFields(
  next: Pick<TaskRow, 'due_by' | 'due_by_warn_days'>,
  before: TaskRow | null,
  now = new Date(),
): Required<Pick<TaskRow, 'due_by' | 'due_by_warn_days' | 'due_by_set_at'>> {
  if (!next.due_by) return { due_by: null, due_by_warn_days: null, due_by_set_at: null }
  const due_by_warn_days = next.due_by_warn_days ?? WARN_DAYS_DEFAULT
  const same = before?.due_by === next.due_by && (before.due_by_warn_days ?? WARN_DAYS_DEFAULT) === due_by_warn_days
  return { due_by: next.due_by, due_by_warn_days, due_by_set_at: same ? (before.due_by_set_at ?? null) : now.toISOString() }
}

/** The row for a new task, or why it can't be saved: no title, or a reminder whose moment has already gone. */
export function newTask(draft: TaskDraft, userId: string, now = new Date(), timeZone = deviceTimeZone()): TaskRow | 'empty' | 'past' {
  const title = withoutHashTags(clipTitle(draft.title))
  const reminder_time = checkedReminder(draft, null, now, timeZone)
  if (!title) return 'empty'
  if (reminder_time === 'past') return 'past'
  return {
    id: draft.id ?? crypto.randomUUID(),
    user_id: userId,
    title,
    notes: draft.notes?.trim() || null,
    due_date: draft.due_date || null,
    priority: draft.priority ?? DEFAULT_PRIORITY,
    reminder_time,
    ...deadlineFields(draft, null, now),
    // Off unless ticked (SPEC §5 Random Quest, Tasks in the draw).
    include_in_quests: draft.include_in_quests === true,
    status: 'open',
    source: draft.source,
    // Set here too, so tasks keep the order they were added in before they reach the server.
    created_at: now.toISOString(),
    deleted_at: null,
  }
}
