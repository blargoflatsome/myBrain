// Sub-tasks (SPEC §5 Tasks, Sub-tasks): the rules for a Parent Task's steps. Pure functions over task rows; the
// database refuses the same breaches (`check_subtask_rules`), so screens ask here first and say why.
import type { TaskRow } from '@/sync/types'
import { clipTitle } from '@/lib/titles'

/** At most this many sub-tasks per Parent Task (SPEC §5 Tasks, Sub-tasks). */
export const MAX_SUBTASKS = 20

export const isSubTask = (task: TaskRow): boolean => !!task.parent_id

const live = (t: TaskRow) => !t.deleted_at

function byOrder(a: TaskRow, b: TaskRow) {
  return (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id)
}

function byCompletion(a: TaskRow, b: TaskRow) {
  return (a.completed_at ?? '').localeCompare(b.completed_at ?? '') || byOrder(a, b)
}

/**
 * A Parent Task's sub-tasks as its page lists them: the open ones in my own order, then the completed ones in the order
 * they were completed. Deleted and cancelled ones (cancelled with a cancelled parent) are not listed.
 */
export function subtasksOf(parentId: string, tasks: readonly TaskRow[]): TaskRow[] {
  const mine = tasks.filter((t) => t.parent_id === parentId && live(t) && t.status !== 'cancelled')
  return [...mine.filter((t) => t.status === 'open').sort(byOrder), ...mine.filter((t) => t.status === 'done').sort(byCompletion)]
}

/** The open sub-tasks in order: what Prev and Next step through. */
export const openSubtasks = (parentId: string, tasks: readonly TaskRow[]): TaskRow[] => subtasksOf(parentId, tasks).filter((t) => t.status === 'open')

/** "2 of 5": the sub-tasks done out of all listed; null when the task has none. */
export function stepProgress(parentId: string, tasks: readonly TaskRow[]): { done: number; total: number } | null {
  const steps = subtasksOf(parentId, tasks)
  return steps.length ? { done: steps.filter((t) => t.status === 'done').length, total: steps.length } : null
}

/** Every step is done, so the Parent Task offers "Complete the task?" (completing the last step never completes it). */
export function allStepsDone(parentId: string, tasks: readonly TaskRow[]): boolean {
  const progress = stepProgress(parentId, tasks)
  return !!progress && progress.done === progress.total
}

/**
 * The open sub-task before or after this one (Prev and Next), null at the ends: no wrapping, completed ones skipped.
 * `openSteps` is `openSubtasks(...)`; a step that isn't open (or isn't listed) has no neighbours.
 */
export function neighbourStep(openSteps: readonly TaskRow[], id: string, direction: 'prev' | 'next'): TaskRow | null {
  const at = openSteps.findIndex((t) => t.id === id)
  if (at < 0) return null
  return openSteps[direction === 'next' ? at + 1 : at - 1] ?? null
}

/**
 * Sub-tasks counted toward the limit: every one not deleted, done ones included (they stay in the list), the same as
 * the database counts.
 */
export function subtaskCount(parentId: string, tasks: readonly TaskRow[]): number {
  return tasks.filter((t) => t.parent_id === parentId && live(t)).length
}

export type SubtaskRefusal = 'no_parent' | 'parent_is_subtask' | 'has_subtasks' | 'parent_gone' | 'full'

/**
 * Why `task` can't be (or become) a sub-task of `parent`, or null when it can. The same rules the database keeps:
 * a parent of mine that exists, one level deep, a task with sub-tasks never becomes one, a deleted or cancelled task
 * takes no new open sub-task, and at most 20.
 */
export function subtaskRefusal(task: TaskRow, parent: TaskRow | null | undefined, tasks: readonly TaskRow[]): SubtaskRefusal | null {
  if (!parent || parent.id === task.id || parent.user_id !== task.user_id) return 'no_parent'
  if (parent.parent_id) return 'parent_is_subtask'
  if (tasks.some((t) => t.parent_id === task.id && live(t))) return 'has_subtasks'
  if (parent.deleted_at || parent.status === 'cancelled') return 'parent_gone'
  if (task.parent_id !== parent.id && subtaskCount(parent.id, tasks) >= MAX_SUBTASKS) return 'full'
  return null
}

/** Whether there is room for one more sub-task under this task. */
export const hasRoomForStep = (parentId: string, tasks: readonly TaskRow[]): boolean => subtaskCount(parentId, tasks) < MAX_SUBTASKS

/** The Parent Task of a sub-task (the one not deleted), or null. */
export const parentOf = (task: TaskRow, tasks: readonly TaskRow[]): TaskRow | null =>
  task.parent_id ? (tasks.find((t) => t.id === task.parent_id && live(t)) ?? null) : null

/**
 * Where "Complete" takes me from a sub-task: the next open one after it, else the first open one before it (none
 * wrapping past the end is a gap in the spec, DECISIONS 2026-12-09), else null for the Parent Task. `openSteps` is
 * taken before the step was completed.
 */
export function stepAfterComplete(openSteps: readonly TaskRow[], id: string): TaskRow | null {
  const at = openSteps.findIndex((t) => t.id === id)
  if (at < 0) return null
  return openSteps[at + 1] ?? openSteps.slice(0, at)[0] ?? null
}

/** A new open sub-task at the end of the Parent Task's order (a sub-task uses its parent's priority). */
export function newStepRow(parent: TaskRow, title: string, tasks: readonly TaskRow[], now: Date = new Date()): TaskRow | null {
  const clipped = clipTitle(title)
  if (!clipped) return null
  const last = Math.max(-1, ...tasks.filter((t) => t.parent_id === parent.id && live(t)).map((t) => t.sort_order ?? 0))
  return {
    id: crypto.randomUUID(),
    user_id: parent.user_id,
    title: clipped,
    notes: null,
    due_date: null,
    priority: parent.priority,
    status: 'open',
    source: 'manual',
    parent_id: parent.id,
    sort_order: last + 1,
    created_at: now.toISOString(),
    deleted_at: null,
  }
}

/** The open sub-tasks with one moved from place `from` to place `to` (Move up, Move down, drag), only those whose place changed. */
export function movedSteps(openSteps: readonly TaskRow[], from: number, to: number): TaskRow[] {
  if (from === to || from < 0 || to < 0 || from >= openSteps.length || to >= openSteps.length) return []
  const order = [...openSteps]
  const [row] = order.splice(from, 1)
  order.splice(to, 0, row!)
  return order.map((t, i) => ({ t, i })).filter(({ t, i }) => t.sort_order !== i).map(({ t, i }) => ({ ...t, sort_order: i }))
}

/** The name shown beneath a scheduled sub-task: its Parent Task's title, or null for any other task. */
export const parentTitle = (task: TaskRow, tasks: readonly TaskRow[]): string | null => (task.parent_id ? (parentOf(task, tasks)?.title ?? task.parent_title ?? null) : null)
