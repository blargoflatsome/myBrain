// Writing tasks (SPEC §5 Tasks).
import type { TaskRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { DEFAULT_PRIORITY } from '@/tasks/rules'
import { blockChange, cancelChange, completeChange, deleteIds, priorityChange, reopenChange, unblockChange } from '@/tasks/changes'
import { breakDown, type BreakDown } from '@/tasks/breakDown'
import { movedSteps, newStepRow, openSubtasks, subtaskRefusal } from '@/tasks/subtasks'
import { newTask, type TaskDraft } from '@/tasks/newTask'
import { cancelState, quietDeadline } from '@/reminders/priority'
import { deviceTimeZone } from '@/time/days'
import { achieved } from '@/celebrate/bus'
import { saveWrittenTags } from '@/tags/actions'
import { withoutHashTags, writtenTags } from '@/tags/rules'

export { checkedReminder, deadlineFields, type TaskDraft } from '@/tasks/newTask'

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
    const saved = await e.save('tasks', { ...quietDeadline(before, row), user_id: uid, title: withoutHashTags(row.title) })
    // Only words written in this save count, so crossing off or moving a task never brings back a tag I deleted.
    const rewritten = !before || before.title !== row.title || (before.notes ?? '') !== (row.notes ?? '')
    await saveWrittenTags(ready, 'task', saved.id, rewritten ? writtenTags(row.title, row.notes) : [], tags)
    // SPEC §5 Tasks, Sub-tasks: a Parent Task's priority goes to its steps.
    if (before) for (const step of priorityChange(before, row, await ready().local.tasks.toArray())) await e.save('tasks', { ...step, user_id: uid })
    // Crossed off just now (not a later edit of a task already done): celebrate it (SPEC §5 Celebrations).
    if (row.status === 'done' && before?.status !== 'done') achieved({ kind: 'task', task: row })
    return saved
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
    // The row as saved now: the one a page or dialog holds may be older than an edit saved a moment ago.
    const fresh = all.find((t) => t.id === task.id) ?? task
    await saveAll(fresh.status === 'done' ? reopenChange(fresh, all) : completeChange(fresh, all, now))
  }

  /** Undo of crossing a task off: reopens it only if it's still done, so a late Undo never crosses it off again. */
  async function reopenTask(id: string) {
    const all = await readAll()
    const task = all.find((t) => t.id === id)
    if (task) await saveAll(reopenChange(task, all))
  }

  /** Cancel a task; a Parent Task cancels its open sub-tasks too. */
  async function cancelTaskWithSteps(task: TaskRow) {
    await saveAll(cancelChange(task, await readAll()))
  }

  /** Mark a task or step blocked, or change why (SPEC §5 Tasks, Blocked). */
  async function blockTask(id: string, reason: string, now = new Date()) {
    const task = await getRow(ready().local, 'tasks', id)
    const blocked = task && blockChange(task, reason, now)
    if (blocked) await ready().engine.save('tasks', { ...quietDeadline(task, blocked, now), user_id: ready().uid })
  }

  /** Unblock a task or step (SPEC §5 Tasks, Blocked). Returns its Undo, which puts back every row it changed. */
  async function unblockTask(id: string, now = new Date()) {
    const { engine: e, uid, local } = ready()
    const all = await readAll()
    const task = all.find((t) => t.id === id)
    const { rows, quiet } = task ? unblockChange(task, all, now, deviceTimeZone()) : { rows: [], quiet: [] }
    // The reminders first, so none shows in the moment before they're quiet.
    for (const item of quiet) {
      const existing = (await local.reminder_state.where('item_id').equals(item.id).toArray()).find((s) => s.date === item.date && !s.deleted_at)
      await e.save('reminder_state', cancelState(item, existing, uid, now))
    }
    for (const row of rows) await e.save('tasks', { ...row, user_id: uid })
    return async () => {
      for (const row of rows) {
        const { due_date, blocked_at = null, blocked_reason = null } = all.find((t) => t.id === row.id)!
        await e.patch('tasks', row.id, () => ({ due_date, blocked_at, blocked_reason }))
      }
    }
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

  /** Add the steps typed in the task editor, in order, after the task is saved; stops at the limit (SPEC §5 Tasks, Sub-tasks). */
  async function addSteps(parentId: string, titles: readonly string[]) {
    for (const title of titles) if ((await addStep(parentId, title)) === 'full') return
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

  return { addTask, saveTask, completeTask, deleteTask, toggleTask, reopenTask, cancelTaskWithSteps, blockTask, unblockTask, addStep, addSteps, saveStep, moveStep, deleteStep, breakItDown }
}
