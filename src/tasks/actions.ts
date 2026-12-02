// Writing tasks (SPEC §5 Tasks).
import type { TaskRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { DEFAULT_PRIORITY, toggleDone } from '@/tasks/rules'
import { reminderInPast, taskReminder } from '@/reminders/priority'
import { clipTitle } from '@/lib/titles'
import { achieved } from '@/celebrate/bus'
import { saveWrittenTags } from '@/tags/actions'
import { hashTagsIn, withoutHashTags } from '@/tags/rules'
import { plainText } from '@/journal/body'

/** A new task as Capture, Orphans, the Tasks page or the task editor gives it. */
export type TaskDraft = Partial<Pick<TaskRow, 'id' | 'notes' | 'due_date' | 'priority' | 'reminder_time'>> & {
  title: string
  /** Where it was added: Capture (and Orphans) or the Tasks page. */
  source: 'capture' | 'manual'
  /** Tag names from the editor, saved after the task. */
  tags?: string[]
}

/**
 * The reminder time a new or edited task keeps (only a High task with a date has one), or 'past' when that moment
 * has already gone: saving never sets a reminder off at once (SPEC §5 High-priority tasks). An unchanged reminder is fine.
 */
export function checkedReminder(
  next: { priority?: number; due_date?: string | null; reminder_time?: string | null },
  before: TaskRow | null,
  now = new Date(),
): string | null | 'past' {
  const due_date = next.due_date || null
  const reminder_time = taskReminder(next.priority ?? DEFAULT_PRIORITY, due_date, next.reminder_time)
  return reminderInPast({ due_date, reminder_time }, before, now) ? 'past' : reminder_time
}

/** What + New task opens the editor with: no title yet, on the day I'm looking at (null for Undated). */
export function blankTask(dueDate: string | null): TaskRow {
  return { id: crypto.randomUUID(), user_id: '', title: '', due_date: dueDate, priority: DEFAULT_PRIORITY, status: 'open', source: 'manual', deleted_at: null }
}

/** The #tags written in a task's title or notes (SPEC §5 #tags as I write). */
const writtenTags = (title: string, notes?: string | null) => hashTagsIn(`${title}\n${plainText(notes ?? '')}`)

export function taskActions({ ready }: ActionContext) {
  /** Add a task (SPEC §5 Tasks). Returns null when it has no title or its reminder has already gone. */
  async function addTask(draft: TaskDraft, now = new Date()) {
    const { engine: e, uid } = ready()
    const title = withoutHashTags(clipTitle(draft.title))
    const reminder_time = checkedReminder(draft, null, now)
    if (!title || reminder_time === 'past') return null
    const row: TaskRow = {
      id: draft.id ?? crypto.randomUUID(),
      user_id: uid,
      title,
      notes: draft.notes?.trim() || null,
      due_date: draft.due_date || null,
      priority: draft.priority ?? DEFAULT_PRIORITY,
      reminder_time,
      status: 'open',
      source: draft.source,
      // Set here too, so tasks keep the order they were added in before they reach the server.
      created_at: now.toISOString(),
      deleted_at: null,
    }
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
