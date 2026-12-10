// Break it down (SPEC §5 Tasks, Sub-tasks). Apart from `subtasks.ts` because it reads the notes' HTML (needs a DOM).
import type { TaskRow } from '@/sync/types'
import { TITLE_MAX } from '@/lib/titles'
import { MAX_SUBTASKS, newStepRow, subtaskCount } from '@/tasks/subtasks'
import { stepsIn, withoutChecklists } from '@/tasks/steps'

export type BreakDown = { notes: string | null; steps: TaskRow[] } | { refused: 'no_checklist' | 'has_steps' | 'too_many' }

/**
 * Break it down (SPEC §5 Tasks, Sub-tasks): each checklist item in the notes becomes a sub-task in reading order,
 * ticked ones already done, and the checklists leave the notes. Only for a task with no sub-tasks and a checklist,
 * and never more than 20 steps.
 */
export function breakDown(task: TaskRow, tasks: readonly TaskRow[], now: Date = new Date()): BreakDown {
  if (task.parent_id || subtaskCount(task.id, tasks) > 0) return { refused: 'has_steps' }
  const items = stepsIn(task.notes)
  if (!items.length) return { refused: 'no_checklist' }
  if (items.length > MAX_SUBTASKS) return { refused: 'too_many' }
  const steps = items.map((item, i): TaskRow => ({
    ...newStepRow(task, item.text, [], now)!,
    // The full words go in the notes when the title had to be shortened.
    notes: item.text.length > TITLE_MAX ? item.text : null,
    sort_order: i,
    ...(item.done ? { status: 'done' as const, completed_at: new Date(now.getTime() + i).toISOString() } : {}),
  }))
  return { notes: withoutChecklists(task.notes), steps }
}
