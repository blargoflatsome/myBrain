// SPEC §10 Assistant connector, the updating tools: crossing off a task, checking in a habit, changing an item and
// deleting one. Each works the way the app does it (the same rules from `src/<feature>/`), with the assistant's
// sign-in. Like the capture tools, each answers with what it did and the one-line summary for the action log.
import type { ConnectorDb } from '@/assistant/connector/db'
import type { Asker } from '@/assistant/connector/reading'
import type {
  HabitLogRow, HabitPauseRow, HabitRow, InboxRow, PostItColor, PostItRow, QuestRow, ReminderStateRow, RoutineRow, RoutineRunRow, RoutineStepRow,
  TaskRow, VaultItemRow, EnergyLevel, TimeBucket,
} from '@/sync/types'
import { messages } from '@/messages'
import { byIdOrName, fit, PRIORITY, Refusal, reordered, saveTasks, shortTitle, tagWritten, type Change, type PriorityName } from '@/assistant/connector/capture'
import { blockChange, completeChange, deleteIds, priorityChange, unblockChange } from '@/tasks/changes'
import { isBlocked } from '@/tasks/rules'
import { movedSteps, openSubtasks } from '@/tasks/subtasks'
import { cancelState, quietDeadline } from '@/reminders/priority'
import { checkedReminder, deadlineFields } from '@/tasks/newTask'
import { dayStatus } from '@/habits/rules'
import { edited, habitGone, toggled, type HabitLogChange, type Moment } from '@/habits/changes'
import { routineGone } from '@/routines/changes'
import { orphanGone } from '@/capture/capture'
import { withRoutineRules } from '@/routines/newRoutine'
import { activeSteps } from '@/routines/rules'
import { clampRating } from '@/vault/rules'
import { clipTitle, NOTES_MAX } from '@/lib/titles'
import { normalizeBody, plainText, toEditorHtml } from '@/journal/body'
import { hashTagsIn, withoutHashTags, writtenTags } from '@/tags/rules'
import { scheduleLine } from '@/assistant/connector/reading'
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

// ---------- get_item ----------

/** The kinds that hold writing longer than a list shows; a routine and its steps are all in list_routines. */
export const WRITING_KINDS = ['task', 'habit', 'vault_item', 'quest', 'post_it', 'orphan'] as const satisfies readonly ItemKind[]

/**
 * One of my things with everything written in it, as stored: the lists show only the start, in plain words. The fields
 * are named as update_item takes them (a Post It's or Orphan's title is its text), so they can be changed and sent back.
 */
export async function getItem(db: ConnectorDb, kind: (typeof WRITING_KINDS)[number], id: string) {
  const row = await rowOf<{ id: string; title?: string; body?: string; notes?: string | null; details?: string | null }>(db, kind, id)
  if (kind === 'post_it' || kind === 'orphan') return { kind, id: row.id, title: row.body }
  return { kind, id: row.id, title: row.title, notes: (kind === 'quest' ? row.details : row.notes) ?? '' }
}

// ---------- complete_task ----------

/** Cross off an open task (never un-crosses one), found by id or title; open tasks win over done ones of that name. */
export async function completeTask(db: ConnectorDb, a: Asker, wanted: string): Promise<Change> {
  const tasks = await db.rows<TaskRow>('tasks')
  const task = byIdOrName(tasks.filter((t) => t.status === 'open'), wanted) ?? byIdOrName(tasks, wanted)
  if (!task) throw new Refusal(m.noTask(wanted))
  if (task.status !== 'open') return { answer: { id: task.id, title: task.title, status: task.status, alreadyDone: true } }
  // A Parent Task takes its open steps with it, and a step goes alone, as in the app (src/tasks/changes.ts).
  const [done, ...steps] = completeChange(task, tasks, a.now)
  await saveTasks(db, [done!, ...steps])
  return {
    answer: { completed: task.parent_id ? 'sub_task' : 'task', id: task.id, title: task.title, alsoCompletedSteps: steps.length || undefined },
    summary: steps.length ? log.completedWithSteps(shortTitle(task.title), steps.length) : log.completed(shortTitle(task.title)),
  }
}

// ---------- check_in_habit ----------

const moment = (a: Asker): Moment => ({ now: a.now, timeZone: a.timeZone, userId: a.userId })

/** A habit's logs and my pauses: all of them, since the server reads them fresh. */
async function historyOf(db: ConnectorDb, habitId: string) {
  const [logs, pauses] = await Promise.all([
    db.rows<HabitLogRow>('habit_logs', { eq: { column: 'habit_id', value: habitId } }),
    db.rows<HabitPauseRow>('habit_pauses'),
  ])
  return { logs, pauses, allHere: true }
}

/** Write a habit change's logs, and its streak numbers when they changed. */
async function saveLogs(db: ConnectorDb, a: Asker, habit: HabitRow, { saveLogs, removeLogs, streak }: HabitLogChange) {
  await db.save('habit_logs', [...removeLogs.map((l) => soft(l, a)), ...saveLogs])
  if (streak?.changed) await db.save('habits', [{ ...habit, current_streak: streak.current, best_streak: streak.best }])
}

/** Check in today's habit, counting exactly as a tap in the app does (SPEC §5 Habits); never undoes a check-in. */
export async function checkInHabit(db: ConnectorDb, a: Asker, wanted: string): Promise<Change> {
  const habit = byIdOrName(await db.rows<HabitRow>('habits'), wanted)
  if (!habit) throw new Refusal(m.noHabit(wanted))
  const history = { habit, ...(await historyOf(db, habit.id)) }
  const status = dayStatus(habit, todayIn(a.timeZone, a.now), history.logs, a.now, a.timeZone, history.pauses)
  if (status === 'completed') return { answer: { id: habit.id, title: habit.title, alreadyDone: true, streak: habit.current_streak ?? 0 } }
  const change = toggled(history, moment(a))
  if (change.kind !== 'complete') throw new Refusal(status === 'not_scheduled' ? m.notDue(habit.title) : m.missedToday(habit.title))
  await saveLogs(db, a, habit, change)
  return { answer: { checkedIn: 'habit', id: habit.id, title: habit.title, streak: change.streak!.current, bestStreak: change.streak!.best }, summary: log.checkedIn(shortTitle(habit.title)) }
}

// ---------- update_item ----------

/** What update_item may change; each kind takes only the fields it has. Null clears a date or reminder. */
export interface ItemChanges {
  title?: string
  notes?: string
  date?: string | null
  priority?: PriorityName
  reminderTime?: string | null
  includeInQuests?: boolean
  /** Paused until it's false again (SPEC §5 Tasks, Blocked), with what it's waiting on. */
  blocked?: boolean
  blockedReason?: string
  dueBy?: string | null
  remindDaysBefore?: number
  /** A step's place among its task's open steps, or a routine step's place in its routine (1 = first). */
  position?: number
  weekdays?: number[] | null
  everyTwoWeeks?: boolean
  /** A routine repeating every month on its start date's day (like a habit). */
  monthly?: boolean
  /** A routine's start date: the day a monthly routine repeats on, and the week every-2-weeks counts from. */
  startDate?: string
  /** A routine step's habit, by id or name; null makes it a plain step again. */
  habit?: string | null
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
  task: ['title', 'notes', 'date', 'priority', 'reminderTime', 'dueBy', 'remindDaysBefore', 'includeInQuests', 'blocked', 'blockedReason', 'position'],
  habit: ['title', 'notes', 'reminderTime', 'highPriority'],
  routine: ['title', 'weekdays', 'everyTwoWeeks', 'monthly', 'startDate', 'reminderTime'],
  routine_step: ['title', 'position', 'habit'],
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

/** Unblock the task being changed (the first of `rows`), adding what else that changes; reminders whose time has gone stay quiet. */
async function unblock(db: ConnectorDb, a: Asker, rows: TaskRow[]) {
  const stored = await db.rows<TaskRow>('tasks')
  const change = unblockChange(rows[0]!, stored.map((t) => rows.find((r) => r.id === t.id) ?? t), a.now, a.timeZone)
  for (const row of change.rows) {
    const at = rows.findIndex((r) => r.id === row.id)
    if (at >= 0) rows[at] = row
    else rows.push(row)
  }
  if (!change.quiet.length) return
  const states = await db.rows<ReminderStateRow>('reminder_state', { since: { column: 'date', value: change.quiet[0]!.date } })
  // One at a time: a new row and one the server wrote have different fields, which one upload can't mix.
  for (const q of change.quiet) await db.save('reminder_state', [cancelState(q, states.find((s) => s.item_id === q.id && s.date === q.date), a.userId, a.now)])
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
    // A sub-task: the title is kept as written (it takes no tags) and the priority is its Parent Task's.
    const step = !!before.parent_id
    if (step && changes.priority !== undefined) throw new Refusal(m.priorityOfStep)
    if (!step && changes.position !== undefined) throw new Refusal(m.positionOfStep)
    const deadline = given.find((k) => k === 'dueBy' || k === 'remindDaysBefore')
    if (step && deadline) throw new Refusal(m.notFor(deadline, log.kinds.sub_task))
    const dueBy = changes.dueBy !== undefined ? changes.dueBy : before.due_by
    if (changes.remindDaysBefore !== undefined && !dueBy) throw new Refusal(m.needsDueBy)
    const { title, notes } = retitled(changes, before.notes)
    checkNotes(notes)
    const next: TaskRow = {
      ...before,
      title: title !== undefined ? (step ? clipTitle(title) : withoutHashTags(title)) : before.title,
      notes: notes?.trim() || null,
      due_date: changes.date !== undefined ? changes.date : before.due_date,
      priority: changes.priority ? PRIORITY[changes.priority] : before.priority,
      reminder_time: changes.reminderTime !== undefined ? changes.reminderTime : before.reminder_time,
      include_in_quests: changes.includeInQuests ?? before.include_in_quests,
      ...(deadline ? deadlineFields({ due_by: dueBy, due_by_warn_days: changes.remindDaysBefore ?? before.due_by_warn_days }, before, a.now) : {}),
    }
    const reminder = checkedReminder(next, before, a.now, a.timeZone)
    if (reminder === 'past') throw new Refusal(m.reminderPast)
    if (!next.title) throw new Refusal(m.empty)
    let first: TaskRow = { ...next, reminder_time: reminder }
    const staysBlocked = changes.blocked ?? isBlocked(before)
    if (changes.blockedReason !== undefined && !staysBlocked) throw new Refusal(m.needsBlocked)
    if (staysBlocked && (changes.blocked || changes.blockedReason !== undefined)) {
      const blocked = blockChange(first, changes.blockedReason ?? before.blocked_reason, a.now)
      if (!blocked) throw new Refusal(m.notOpenToBlock)
      first = blocked
    }
    const rows: TaskRow[] = [quietDeadline(before, first, a.now, a.timeZone)]
    if (changes.position !== undefined) {
      // Moves among the open steps, like Move up and Move down; the others whose place changes are written too.
      if (before.status !== 'open') throw new Refusal(m.stepNotOpen)
      const open = openSubtasks(before.parent_id!, await db.rows<TaskRow>('tasks'))
      const from = open.findIndex((t) => t.id === before.id)
      const to = Math.min(Math.max(changes.position, 1), open.length) - 1
      for (const moved of movedSteps(open, from, to)) {
        if (moved.id === before.id) rows[0] = { ...rows[0]!, sort_order: moved.sort_order }
        else rows.push(moved)
      }
    }
    if (!step) rows.push(...priorityChange(before, rows[0]!, await db.rows<TaskRow>('tasks')))
    if (changes.blocked === false) await unblock(db, a, rows)
    await saveTasks(db, rows)
    if (!step && (title !== undefined || changes.notes !== undefined)) await tagWritten(db, a, 'task', before.id, writtenTags(title ?? before.title, next.notes))
    return { answer: { changed: step ? 'sub_task' : kind, id: before.id, title: next.title }, summary: log.changed(step ? log.kinds.sub_task : label, shortTitle(next.title)) }
  }

  if (kind === 'habit') {
    const before = await rowOf<HabitRow>(db, kind, id)
    const { title, notes } = retitled(changes, before.notes)
    checkNotes(notes)
    const change = edited(before, {
      ...before,
      title: title ?? before.title,
      notes: notes?.trim() || null,
      notify_time: changes.reminderTime !== undefined ? changes.reminderTime : before.notify_time,
      is_priority: changes.highPriority ?? before.is_priority,
    }, await historyOf(db, before.id), moment(a))
    const next = change.habit
    if (!next.title) throw new Refusal(m.empty)
    await db.save('habits', [next])
    await tagWritten(db, a, 'habit', before.id, change.tags)
    await saveLogs(db, a, next, { ...change, streak: null })
    return { answer: { changed: kind, id: before.id, title: next.title, reminderTime: next.notify_time ?? undefined, priority: next.is_priority || undefined }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'routine') {
    const before = await rowOf<RoutineRow>(db, kind, id)
    // What the routine editor keeps to: running any time (no weekdays) means no reminder and no every-2-weeks.
    const weekdays = changes.weekdays !== undefined ? changes.weekdays : before.weekdays
    if (!weekdays && changes.reminderTime) throw new Refusal(m.noReminderAnytime)
    const next = withRoutineRules({
      ...before,
      title: changes.title ?? before.title,
      weekdays,
      week_interval: weekdays ? (changes.everyTwoWeeks === undefined ? before.week_interval : changes.everyTwoWeeks ? 2 : 1) : 1,
      // Every month and every 2 weeks are alternatives, as in the form: choosing one switches the other off.
      monthly: weekdays ? (changes.monthly ?? (changes.everyTwoWeeks ? false : before.monthly)) : false,
      start_date: changes.startDate ?? before.start_date,
      notify_time: changes.reminderTime !== undefined ? changes.reminderTime : before.notify_time,
    })
    if (!next.title) throw new Refusal(m.empty)
    await db.save('routines', [next])
    if (changes.title !== undefined) await tagWritten(db, a, 'routine', before.id, hashTagsIn(changes.title))
    return { answer: { changed: kind, id: before.id, title: next.title, schedule: scheduleLine(next), reminderTime: next.notify_time?.slice(0, 5) ?? undefined }, summary: log.changed(label, shortTitle(next.title)) }
  }

  if (kind === 'routine_step') {
    const before = await rowOf<RoutineStepRow>(db, kind, id)
    let habitId = before.habit_id ?? null
    let title = before.title
    // A habit step is that habit (its name as it is now); null makes it a plain step again, keeping its words.
    if (changes.habit === null) habitId = null
    else if (changes.habit !== undefined) {
      const habit = byIdOrName(await db.rows<HabitRow>('habits'), changes.habit)
      if (!habit) throw new Refusal(m.noHabit(changes.habit))
      habitId = habit.id
      title = habit.title
    }
    if (changes.title !== undefined) {
      if (habitId) throw new Refusal(m.stepIsHabit)
      title = clipTitle(changes.title)
    }
    if (!title) throw new Refusal(m.empty)
    const edited: RoutineStepRow = { ...before, title, habit_id: habitId }
    let rows = [edited]
    if (changes.position !== undefined) {
      // Moved among the routine's steps; the others whose place changes are written too.
      const current = activeSteps(await db.rows<RoutineStepRow>('routine_steps', { eq: { column: 'routine_id', value: before.routine_id } }), before.routine_id)
      const order = current.filter((s) => s.id !== before.id)
      order.splice(Math.min(Math.max(changes.position, 1), current.length) - 1, 0, edited)
      rows = reordered(order)
      if (!rows.some((r) => r.id === before.id)) rows.push(edited)
    }
    await db.save('routine_steps', rows)
    return { answer: { changed: kind, id: before.id, title, habitId: habitId ?? undefined, position: changes.position }, summary: log.changed(label, shortTitle(title)) }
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
      title: title !== undefined ? withoutHashTags(title) : before.title,
      details: notes?.trim() || null,
      energy_level: changes.energy ?? before.energy_level,
      time_bucket: changes.time ?? before.time_bucket,
    }
    if (!next.title) throw new Refusal(m.empty)
    await db.save('quests', [next])
    if (title !== undefined || changes.notes !== undefined) await tagWritten(db, a, 'quest', before.id, writtenTags(title ?? before.title, next.details))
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
  // A habit's or routine's delete is worked out by its change module, as in the app (docs/rules/code-map.md).
  let gone: Record<string, { id: string }[]> = { [TABLE[kind]]: [soft(row, a)] }
  if (kind === 'habit') {
    const logs = await db.rows<HabitLogRow>('habit_logs', { eq: { column: 'habit_id', value: row.id } })
    const steps = await db.rows<RoutineStepRow>('routine_steps', { eq: { column: 'habit_id', value: row.id } })
    gone = habitGone(row as unknown as HabitRow, logs, steps, a)
  } else if (kind === 'task') {
    // A Parent Task's sub-tasks go with it, as in the app (src/tasks/changes.ts).
    const tasks = await db.rows<TaskRow>('tasks')
    const ids = new Set(deleteIds(row as unknown as TaskRow, tasks))
    gone = { tasks: tasks.filter((t) => ids.has(t.id)).map((t) => soft(t, a)) }
  } else if (kind === 'routine') {
    const runs = await db.rows<RoutineRunRow>('routine_runs', { eq: { column: 'routine_id', value: row.id } })
    gone = routineGone(row as unknown as RoutineRow, runs, a)
  }
  for (const [table, rows] of Object.entries(gone)) if (rows.length) await db.save(table, rows)
  if (kind === 'orphan') {
    const cleared = orphanGone(await db.rows<InboxRow>('inbox'), a.userId, a.now)
    if (cleared) await db.save('activity_log', [cleared])
  }
  const name = nameOf(kind, row)
  return { answer: { deleted: kind, id: row.id, title: name }, summary: log.deleted(log.kinds[kind], name) }
}
