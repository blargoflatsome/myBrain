// Writing tasks (SPEC §5 Tasks).
import type { TaskRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { DEFAULT_PRIORITY, HIGH } from '@/tasks/rules'
import { cancelChange, completeChange, deleteIds, reopenChange } from '@/tasks/changes'
import { breakDown, type BreakDown } from '@/tasks/breakDown'
import { movedSteps, newStepRow, openSubtasks, subtaskRefusal } from '@/tasks/subtasks'
import { newTask, type TaskDraft } from '@/tasks/newTask'
import { achieved } from '@/celebrate/bus'
import { saveWrittenTags } from '@/tags/actions'
import { hashTagsIn, withoutHashTags, writtenTags } from '@/tags/rules'
import { plainText } from '@/journal/body'

export { checkedReminder, type TaskDraft } from '@/tasks/newTask'

/** What + New task opens the editor with: no title yet, on the day I'm looking at (null for Undated). */
export function blankTask(dueDate: string | null): TaskRow {
  return { id: crypto.randomUUID(), user_id: '', title: '', due_date: dueDate, priority: DEFAULT_PRIORITY, status: 'open', source: 'manual', deleted_at: null }
}

export function taskActions({ ready }: ActionContext) {
  /** Add a task (SPEC §5 Tasks). Returns null when it has no title or its reminder has already gone. */
  async function addTask(draft: TaskDraft, now = new Date()) {
    const { engine: e, uid } = ready()
    const row = newTask(draft, uid, now)
    if (typeof row === 'string') return null
    const saved = await e.save('tasks', row)
    await saveWrittenTags(ready, 'task', saved.id, writtenTags(draft.title, draft.notes), draft.tags)
    return saved
  }

  /** Save a task as changed; with `tags` (from the editor), its tags too, after it. */
  async function saveTask(row: TaskRow, tags?: string[]) {
    const { engine: e, uid, local } = ready()
    const before = await local.tasks.get(row.id)
    const saved = await e.save('tasks', { ...row, user_id: uid, title: withoutHashTags(row.title) })
    // Only words written in this save count, so crossing off or moving a task never brings back a tag I deleted.
    const rewritten = !before || before.title !== row.title || (before.notes ?? '') !== (row.notes ?? '')
    await saveWrittenTags(ready, 'task', saved.id, rewritten ? writtenTags(row.title, row.notes) : [], tags)
    // SPEC §5 Tasks, Sub-tasks: a sub-task uses its Parent Task's priority (kept on its row, where reminders read it), and
    // loses its reminder when the parent is no longer High.
    if (before && !row.parent_id && (before.priority ?? DEFAULT_PRIORITY) !== (row.priority ?? DEFAULT_PRIORITY)) {
      for (const step of (await ready().local.tasks.toArray()).filter((t) => t.parent_id === row.id && !t.deleted_at)) {
        await e.save('tasks', { ...step, user_id: uid, priority: row.priority, reminder_time: (row.priority ?? DEFAULT_PRIORITY) >= HIGH ? step.reminder_time : null })
      }
    }
    // Crossed off just now (not a later edit of a task already done): celebrate it (SPEC §5 Celebrations).
    if (row.status === 'done' && before?.status !== 'done') achieved({ kind: 'task', task: row })
    return saved
  }

  /**
   * Change only a task's notes: ticking or adding a step (SPEC §5 Tasks, Steps); no Undo, ticking again undoes it.
   * `change` is applied to the notes as saved now, so a tick made a moment ago is never written over.
   */
  async function saveTaskNotes(id: string, change: (notes: string) => string) {
    let before = ''
    let after = ''
    await ready().engine.patch('tasks', id, (fresh) => {
      before = fresh.notes ?? ''
      after = change(before)
      return after === before ? null : { notes: after }
    })
    // A #word in a step added here becomes a tag, like one written in the editor (SPEC §5 #tags as I write).
    const had = new Set(hashTagsIn(plainText(before)).map((n) => n.toLowerCase()))
    const written = hashTagsIn(plainText(after)).filter((n) => !had.has(n.toLowerCase()))
    await saveWrittenTags(ready, 'task', id, written)
  }

  /** Every task of mine that isn't deleted, as the rules need them. */
  const readAll = async () => (await ready().local.tasks.toArray()).filter((t) => !t.deleted_at)

  /** Save the rows a change gave back, a Parent Task before its steps; only the task itself celebrates, not the steps it takes along. */
  async function saveAll(rows: TaskRow[]) {
    for (const [i, row] of rows.entries()) {
      if (i === 0) await saveTask(row)
      else await ready().engine.save('tasks', { ...row, user_id: ready().uid })
    }
  }

  /** Cross a task or sub-task off, or put it back: a Parent Task takes its open sub-tasks along (SPEC §5 Tasks, Sub-tasks). */
  async function toggleTask(task: TaskRow, now = new Date()) {
    const all = await readAll()
    await saveAll(task.status === 'done' ? reopenChange(task, all) : completeChange(task, all, now))
  }

  /** Cancel a task; a Parent Task cancels its open sub-tasks too. */
  async function cancelTaskWithSteps(task: TaskRow) {
    await saveAll(cancelChange(task, await readAll()))
  }

  /** Delete a task and, for a Parent Task, its sub-tasks. Returns its Undo, which brings them all back (SPEC §2). */
  async function deleteTask(id: string) {
    const all = await readAll()
    const task = all.find((t) => t.id === id)
    return removeWithUndo(ready, 'tasks', task ? deleteIds(task, all) : [id])
  }

  /** Cross a task off if it is still open (never un-crosses it), for "Do it" and the slide to complete. */
  async function completeTask(id: string, now = new Date()) {
    const task = await getRow(ready().local, 'tasks', id)
    if (task?.status === 'open') await saveAll(completeChange(task, await readAll(), now))
  }

  /** Add a sub-task at the end of a Parent Task's list; says why when it can't (SPEC §5 Tasks, Sub-tasks). */
  async function addStep(parentId: string, title: string, now = new Date()): Promise<TaskRow | 'empty' | 'full' | 'gone'> {
    const all = await readAll()
    const parent = all.find((t) => t.id === parentId)
    const row = parent && newStepRow(parent, title, all, now)
    if (!parent) return 'gone'
    if (!row) return 'empty'
    // The new row isn't one of its parent's yet, so the limit counts it as one more.
    const refusal = subtaskRefusal({ ...row, parent_id: null }, parent, all)
    if (refusal) return refusal === 'full' ? 'full' : 'gone'
    return ready().engine.save('tasks', row)
  }

  /** Save a sub-task's own fields (title, notes, date, reminder); it takes no tags (SPEC §5 Tasks, Sub-tasks). */
  const saveStep = (row: TaskRow) => ready().engine.save('tasks', { ...row, user_id: ready().uid })

  /** Move an open sub-task from place `from` to place `to` among its Parent Task's open ones (drag, Move up, Move down). */
  async function moveStep(parentId: string, from: number, to: number) {
    const open = openSubtasks(parentId, await readAll())
    for (const row of movedSteps(open, from, to)) await ready().engine.patch('tasks', row.id, () => ({ sort_order: row.sort_order }))
  }

  /** Delete one sub-task for good (soft delete); the page asked first, so there is no Undo (SPEC §2). */
  async function deleteStep(id: string) {
    await ready().engine.removeMany('tasks', [id])
  }

  /** Break it down: turn the notes' checklist into sub-tasks (SPEC §5 Tasks). Returns why it can't, or the new count. */
  async function breakItDown(id: string, now = new Date()): Promise<number | Extract<BreakDown, { refused: string }>['refused']> {
    const all = await readAll()
    const task = all.find((t) => t.id === id)
    if (!task) return 'no_checklist'
    const plan = breakDown(task, all, now)
    if ('refused' in plan) return plan.refused
    // The Parent Task first, so its steps never reach the server before the notes that held them.
    await ready().engine.save('tasks', { ...task, notes: plan.notes })
    for (const step of plan.steps) await ready().engine.save('tasks', { ...step, user_id: ready().uid })
    return plan.steps.length
  }

  return { addTask, saveTask, saveTaskNotes, completeTask, deleteTask, toggleTask, cancelTaskWithSteps, addStep, saveStep, moveStep, deleteStep, breakItDown }
}
