// SPEC §10 Assistant connector, the updating tools: crossing off a task, checking in a habit, changing an item and
// deleting one. Each works the way the app does it (the same rules from `src/<feature>/`), with the assistant's
// sign-in. Like the capture tools, each answers with what it did and the one-line summary for the action log.
import type { ConnectorDb } from '@/assistant/connector/db'
import type { Asker } from '@/assistant/connector/reading'
import type {
  ActivityLogRow, HabitLogRow, HabitPauseRow, HabitRow, InboxRow, PostItColor, PostItRow, QuestRow, RoutineRow, RoutineStepRow,
  TaskRow, VaultItemRow, EnergyLevel, TimeBucket,
} from '@/sync/types'
import { messages } from '@/messages'
import { byIdOrName, fit, PRIORITY, Refusal, shortTitle, tagWritten, type Change, type PriorityName } from '@/assistant/connector/capture'
import { toggleDone } from '@/tasks/rules'
import { checkedReminder } from '@/tasks/newTask'
import { dayStatus, habitRefresh, logIdFor, toggleAction, withHabitRules } from '@/habits/rules'
import { withRoutineRules } from '@/routines/newRoutine'
import { clampRating } from '@/vault/rules'
import { clipTitle, NOTES_MAX } from '@/lib/titles'
import { normalizeBody, plainText, toEditorHtml } from '@/journal/body'
import { hashTagsIn, withoutHashTags, writtenTags } from '@/tags/rules'
import { todayIn } from '@/time/days'

const m = messages.assistantTools
const log = messages.assistantLog

/** The kinds of things the assistant can change or delete. */
export const ITEM_KINDS = ['task', 'habit', 'routine', 'routine_step', 'vault_item', 'quest', 'post_it', 'orphan'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]

const TABLE: Record<ItemKind, string> = {
  task: 'tasks', habit: 'habits', routine: 'routines', routine_step: 'routine_steps', vault_item: 'vault_items', quest: 'quests', post_it: 'post_its', orphan: 'inbox',
}

/** One of my live rows by id, or a refusal saying there's no such item. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function rowOf<T extends { id: string }>(db: ConnectorDb, kind: ItemKind, id: string): Promise<T> {
  // Ids are uuids; anything else can't be one of mine (and the database would refuse to compare it).
  if (!UUID.test(id.trim())) throw new Refusal(m.noItem(log.kinds[kind]))
  const [row] = await db.rows<T>(TABLE[kind], { eq: { column: 'id', value: id.trim() } })
  if (!row) throw new Refusal(m.noItem(log.kinds[kind]))
  return row
}

/** What an item is called, for the action log: its title, or its first words. */
function nameOf(kind: ItemKind, row: Record<string, unknown>): string {
  if (kind === 'orphan') return shortTitle(String(row.body ?? ''))
  if (kind === 'post_it') return shortTitle(plainText(String(row.body ?? '')))
  return shortTitle(String(row.title ?? ''))
}

const soft = <T extends object>(row: T, a: Asker): T => ({ ...row, deleted_at: a.now.toISOString() })

// ---------- complete_task ----------

/** Cross off an open task (never un-crosses one), found by id or title; open tasks win over done ones of that name. */
export async function completeTask(db: ConnectorDb, a: Asker, wanted: string): Promise<Change> {
  const tasks = await db.rows<TaskRow>('tasks')
  const task = byIdOrName(tasks.filter((t) => t.status === 'open'), wanted) ?? byIdOrName(tasks, wanted)
  if (!task) throw new Refusal(m.noTask(wanted))
  if (task.status !== 'open') return { answer: { id: task.id, title: task.title, status: task.status, alreadyDone: true } }
  const done = toggleDone(task, a.now)
  await db.save('tasks', [done])
  return { answer: { completed: 'task', id: task.id, title: task.title }, summary: log.completed(shortTitle(task.title)) }
}

// ---------- check_in_habit ----------

/** A habit's logs, pauses and refreshed streak, written the way the app's refresh writes them. */
async function refreshHabit(db: ConnectorDb, a: Asker, habit: HabitRow, logs: HabitLogRow[], pauses: HabitPauseRow[]) {
  const { remove, add, current, best } = habitRefresh(habit, logs, a.now, a.timeZone, pauses, a.userId)
  await db.save('habit_logs', [...remove.map((l) => soft(l, a)), ...add])
  if (current !== habit.current_streak || best !== habit.best_streak) await db.save('habits', [{ ...habit, current_streak: current, best_streak: best }])
  return { current, best }
}

/** Check in today's habit, counting exactly as a tap in the app does (SPEC §5 Habits); never undoes a check-in. */
export async function checkInHabit(db: ConnectorDb, a: Asker, wanted: string): Promise<Change> {
  const habit = byIdOrName(await db.rows<HabitRow>('habits'), wanted)
  if (!habit) throw new Refusal(m.noHabit(wanted))
  const [logs, pauses] = await Promise.all([
    db.rows<HabitLogRow>('habit_logs', { eq: { column: 'habit_id', value: habit.id } }),
    db.rows<HabitPauseRow>('habit_pauses'),
  ])
  const date = todayIn(a.timeZone, a.now)
  const status = dayStatus(habit, date, logs, a.now, a.timeZone, pauses)
  if (status === 'completed') return { answer: { id: habit.id, title: habit.title, alreadyDone: true, streak: habit.current_streak ?? 0 } }
  if (toggleAction(habit, date, logs, a.now, a.timeZone, pauses).kind !== 'complete') {
    throw new Refusal(status === 'not_scheduled' ? m.notDue(habit.title) : m.missedToday(habit.title))
  }
  const done: HabitLogRow = { id: logIdFor(habit.id, date), user_id: a.userId, habit_id: habit.id, date, status: 'completed', completed_at: a.now.toISOString(), deleted_at: null }
  await db.save('habit_logs', [done])
  const { current, best } = await refreshHabit(db, a, habit, [...logs.filter((l) => l.id !== done.id), done], pauses)
  return { answer: { checkedIn: 'habit', id: habit.id, title: habit.title, streak: current, bestStreak: best }, summary: log.checkedIn(shortTitle(habit.title)) }
}

// ---------- update_item ----------

/** What update_item may change; each kind takes only the fields it has. Null clears a date or reminder. */
export interface ItemChanges {
  title?: string
  notes?: string
  date?: string | null
  priority?: PriorityName
  reminderTime?: string | null
  highPriority?: boolean
  rating?: number | null
  link?: string | null
  important?: boolean
  checked?: boolean
  energy?: EnergyLevel
  time?: TimeBucket
  color?: PostItColor
}

const FIELDS: Record<ItemKind, (keyof ItemChanges)[]> = {
  task: ['title', 'notes', 'date', 'priority', 'reminderTime'],
  habit: ['title', 'notes', 'reminderTime', 'highPriority'],
  routine: ['title'],
  routine_step: ['title'],
  vault_item: ['title', 'notes', 'rating', 'link', 'important', 'checked'],
  quest: ['title', 'notes', 'energy', 'time'],
  post_it: ['title', 'color'],
  orphan: ['title'],
}

/** A new title (and any notes it brings), fitted like Capture: anything past one line or 500 characters joins the notes. */
function retitled(changes: ItemChanges, notesBefore: string | null | undefined): { title?: string; notes: string | null } {
  if (changes.title === undefined) return { notes: changes.notes ?? notesBefore ?? null }
  return fit(changes.title, changes.notes ?? notesBefore)
}

function checkNotes(notes: string | null | undefined) {
  if ((notes?.length ?? 0) > NOTES_MAX) throw new Refusal(m.tooLong)
}

/** Change one of my things by id. Only the fields given change; #words in a new title or notes become tags. */
export async function updateItem(db: ConnectorDb, a: Asker, kind: ItemKind, id: string, changes: ItemChanges): Promise<Change> {
  const given = (Object.keys(changes) as (keyof ItemChanges)[]).filter((k) => changes[k] !== undefined)
  if (!given.length) throw new Refusal(m.nothingToChange)
  const wrong = given.find((k) => !FIELDS[kind].includes(k))
  if (wrong) throw new Refusal(m.notFor(wrong, log.kinds[kind]))
  const label = log.kinds[kind]

  if (kind === 'task') {
    const before = await rowOf<TaskRow>(db, kind, id)
    const { title, notes } = retitled(changes, before.notes)
    checkNotes(notes)
    const next: TaskRow = {
      ...before,
      title: title !== undefined ? withoutHashTags(title) : before.title,
      notes: notes?.trim() || null,
      due_date: changes.date !== undefined ? changes.date : before.due_date,
      priority: changes.priority ? PRIORITY[changes.priority] : before.priority,
      reminder_time: changes.reminderTime !== undefined ? changes.reminderTime : before.reminder_time,
    }
    const reminder = checkedReminder(next, before, a.now, a.timeZone)
    if (reminder === 'past') throw new Refusal(m.reminderPast)
    if (!next.title) throw new Refusal(m.empty)
    await db.save('tasks', [{ ...next, reminder_time: reminder }])
    if (title !== undefined || changes.notes !== undefined) await tagWritten(db, a, 'task', before.id, writtenTags(title ?? before.title, next.notes))
    return { answer: { changed: kind, id: before.id, title: next.title }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'habit') {
    const before = await rowOf<HabitRow>(db, kind, id)
    const { title, notes } = retitled(changes, before.notes)
    checkNotes(notes)
    const today = todayIn(a.timeZone, a.now)
    // The same rules as the habit editor: a start date already past is kept.
    const next = withHabitRules({
      ...before,
      title: title !== undefined ? withoutHashTags(title) : before.title,
      notes: notes?.trim() || null,
      notify_time: changes.reminderTime !== undefined ? changes.reminderTime : before.notify_time,
      is_priority: changes.highPriority ?? before.is_priority,
    }, before.start_date < today ? before.start_date : today)
    if (!next.title) throw new Refusal(m.empty)
    await db.save('habits', [next])
    if (title !== undefined || changes.notes !== undefined) await tagWritten(db, a, 'habit', before.id, writtenTags(title ?? before.title, next.notes))
    // A new reminder time moves a timer habit's deadline, so its streak is worked out again, as the app does.
    const [logs, pauses] = await Promise.all([
      db.rows<HabitLogRow>('habit_logs', { eq: { column: 'habit_id', value: before.id } }),
      db.rows<HabitPauseRow>('habit_pauses'),
    ])
    await refreshHabit(db, a, next, logs, pauses)
    return { answer: { changed: kind, id: before.id, title: next.title, reminderTime: next.notify_time ?? undefined, priority: next.is_priority || undefined }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'routine') {
    const before = await rowOf<RoutineRow>(db, kind, id)
    const next = withRoutineRules({ ...before, title: changes.title! })
    if (!next.title) throw new Refusal(m.empty)
    await db.save('routines', [next])
    await tagWritten(db, a, 'routine', before.id, hashTagsIn(changes.title!))
    return { answer: { changed: kind, id: before.id, title: next.title }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'routine_step') {
    const before = await rowOf<RoutineStepRow>(db, kind, id)
    if (before.habit_id) throw new Refusal(m.stepIsHabit)
    const title = clipTitle(changes.title!)
    if (!title) throw new Refusal(m.empty)
    await db.save('routine_steps', [{ ...before, title }])
    return { answer: { changed: kind, id: before.id, title }, summary: log.changed(label, shortTitle(title)) }
  }

  if (kind === 'vault_item') {
    const before = await rowOf<VaultItemRow>(db, kind, id)
    const { title, notes } = retitled(changes, before.notes)
    checkNotes(notes)
    const next: VaultItemRow = {
      ...before,
      title: title ?? before.title,
      notes: notes?.trim() || null,
      rating: changes.rating !== undefined ? clampRating(changes.rating) : before.rating,
      link: changes.link !== undefined ? changes.link?.trim() || null : before.link,
      important: changes.important ?? before.important,
      checked: changes.checked ?? before.checked,
    }
    if (!next.title) throw new Refusal(m.empty)
    await db.save('vault_items', [next])
    return { answer: { changed: kind, id: before.id, title: next.title, checked: next.checked || undefined }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'quest') {
    const before = await rowOf<QuestRow>(db, kind, id)
    const { title, notes } = retitled(changes, before.details)
    checkNotes(notes)
    const next: QuestRow = {
      ...before,
      title: title ?? before.title,
      details: notes?.trim() || null,
      energy_level: changes.energy ?? before.energy_level,
      time_bucket: changes.time ?? before.time_bucket,
    }
    if (!next.title) throw new Refusal(m.empty)
    await db.save('quests', [next])
    return { answer: { changed: kind, id: before.id, title: next.title }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'post_it') {
    const before = await rowOf<PostItRow>(db, kind, id)
    const body = changes.title !== undefined ? normalizeBody(toEditorHtml(changes.title)) : before.body
    if (!body) throw new Refusal(m.empty)
    checkNotes(body)
    await db.save('post_its', [{ ...before, body, color: changes.color ?? before.color }])
    return { answer: { changed: kind, id: before.id }, summary: log.changed(label, nameOf(kind, { body })) }
  }

  const before = await rowOf<InboxRow>(db, kind, id)
  const body = changes.title!.trim()
  if (!body) throw new Refusal(m.empty)
  checkNotes(body)
  await db.save('inbox', [{ ...before, body }])
  return { answer: { changed: kind, id: before.id }, summary: log.changed(label, shortTitle(body)) }
}

// ---------- delete_item ----------

/** Delete one of my things by id: a soft delete, like the app's, taking along what the app's delete takes. */
export async function deleteItem(db: ConnectorDb, a: Asker, kind: ItemKind, id: string): Promise<Change> {
  const row = await rowOf<{ id: string } & Record<string, unknown>>(db, kind, id)
  await db.save(TABLE[kind], [soft(row, a)])
  if (kind === 'habit') {
    // A routine step that is this habit goes too (SPEC §5 Routines).
    const steps = await db.rows<RoutineStepRow>('routine_steps', { eq: { column: 'habit_id', value: row.id } })
    await db.save('routine_steps', steps.map((s) => soft(s, a)))
  }
  if (kind === 'orphan' && !(await db.rows<InboxRow>('inbox')).length) {
    // Emptying Orphans counts toward a trophy, as it does in the app (SPEC §5 Trophies).
    const cleared: ActivityLogRow = { id: crypto.randomUUID(), user_id: a.userId, kind: 'orphans_cleared', at: a.now.toISOString(), detail: {}, deleted_at: null }
    await db.save('activity_log', [cleared])
  }
  const name = nameOf(kind, row)
  return { answer: { deleted: kind, id: row.id, title: name }, summary: log.deleted(log.kinds[kind], name) }
}
