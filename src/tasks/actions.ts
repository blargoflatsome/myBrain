// Writing tasks (SPEC §5 Tasks).
import type { TaskRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { DEFAULT_PRIORITY, toggleDone } from '@/tasks/rules'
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

  /** Delete a task. Returns its Undo (SPEC §2). */
  const deleteTask = (id: string) => removeWithUndo(ready, 'tasks', [id])

  /** Cross a task off if it is still open (never un-crosses it), for "Do it" and the slide to complete. */
  async function completeTask(id: string, now = new Date()) {
    const task = await getRow(ready().local, 'tasks', id)
    if (task?.status === 'open') await saveTask(toggleDone(task, now))
  }

  return { addTask, saveTask, saveTaskNotes, completeTask, deleteTask }
}
