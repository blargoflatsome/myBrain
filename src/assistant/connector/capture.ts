// SPEC §10 Assistant connector, the capture tools: an assistant adds what it sorted out of a brain dump. Each new row
// is made by the same builder the app's actions use (`src/<feature>/new*.ts`), so it gets the same defaults, size
// limits and #tags; it is saved with the assistant's sign-in. Answers name what was made (ids included, for later
// changes) and give the one-line summary for the action log; a refusal is a past-you line from messages.ts, for the
// assistant to pass on.
import { DbError, type ConnectorDb } from '@/assistant/connector/db'
import type { Asker } from '@/assistant/connector/reading'
import type { HabitRow, ItemTagRow, PostItColor, PostItRow, RoutineRow, RoutineStepRow, TaggedType, TagRow, TaskRow, VaultBucketRow, EnergyLevel, TimeBucket } from '@/sync/types'
import { messages } from '@/messages'
import { fitTitle, newOrphan, buildBucket } from '@/capture/capture'
import { newTask } from '@/tasks/newTask'
import { MAX_SUBTASKS, newStepRow, subtaskCount, subtaskRefusal } from '@/tasks/subtasks'
import { habitFrom } from '@/habits/newHabit'
import { newRoutine, newRoutineStep, withRoutineRules } from '@/routines/newRoutine'
import { activeSteps } from '@/routines/rules'
import { newVaultItem } from '@/vault/newVaultItem'
import { newQuest } from '@/quests/newQuest'
import { newPostIt } from '@/postits/rules'
import { hashTagsIn, mergeTagNames, tagChanges, tagsOf, withoutHashTags, writtenTags } from '@/tags/rules'
import { plainText, toEditorHtml } from '@/journal/body'
import { todayIn } from '@/time/days'
import { NOTES_MAX } from '@/lib/titles'

const m = messages.assistantTools
const log = messages.assistantLog

/** Why a tool didn't save: its past-you line. */
export class Refusal extends Error {}

/** What a tool that changes things did: its answer, and its line for the action log (none when nothing changed). */
export interface Change {
  answer: unknown
  summary?: string
}

export const PRIORITY = { low: 1, medium: 2, high: 3 } as const
export type PriorityName = keyof typeof PRIORITY

/** A title short enough for one line of the action log. */
export const shortTitle = (text: string, max = 80) => {
  const line = text.trim().split(/\r?\n/)[0]!.trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/**
 * Put the #tags written in an item's words on it, keeping the tags it has and making any tag I don't have yet
 * (SPEC §5 #tags as I write).
 */
export async function tagWritten(db: ConnectorDb, a: Asker, type: TaggedType, itemId: string, names: string[]) {
  if (!names.length) return
  const [tags, itemTags] = await Promise.all([db.rows<TagRow>('tags'), db.rows<ItemTagRow>('item_tags', { eq: { column: 'item_id', value: itemId } })])
  const have = tagsOf(itemTags, tags, type, itemId).map((t) => t.name)
  const { newTags, add } = tagChanges(a.userId, type, itemId, mergeTagNames(have, names), tags, itemTags)
  await db.save('tags', newTags)
  await db.save('item_tags', add)
}

/**
 * Like Capture: a title is one line; anything after the first line (or past 500 characters) moves into the notes,
 * which must still fit the server's limit.
 */
export function fit(text: string, notes?: string | null) {
  const fitted = fitTitle(text, notes)
  if ((fitted.notes?.length ?? 0) > NOTES_MAX) throw new Refusal(m.tooLong)
  return fitted
}

/** A list in its new order, as rows with their new places: only those whose place changed. */
export const reordered = <T extends { position: number }>(order: T[]): T[] => order.map((s, i) => ({ ...s, position: i })).filter((_, i) => order[i]!.position !== i)

/** A thing named by its id or its name (any case), among my live rows. */
export const byIdOrName = <T extends { id: string; title: string }>(rows: T[], wanted: string) => {
  const lower = wanted.trim().toLowerCase()
  return rows.find((r) => r.id === wanted.trim()) ?? rows.find((r) => r.title.trim().toLowerCase() === lower)
}

// ---------- quick_capture ----------

export async function quickCapture(db: ConnectorDb, a: Asker, text: string): Promise<Change> {
  const row = newOrphan(text, a.userId, a.now)
  if (!row) throw new Refusal(m.empty)
  await db.save('inbox', [row])
  return { answer: { added: 'orphan', id: row.id }, summary: log.added(log.kinds.orphan, shortTitle(row.body)) }
}

// ---------- create_task ----------

/** A sub-task to make: its title, and optionally its notes and the day it's for. */
export interface StepDraft {
  title: string
  notes?: string
  date?: string
}

export interface TaskInput {
  title: string
  notes?: string
  date?: string
  priority?: PriorityName
  reminderTime?: string
  dueBy?: string
  remindDaysBefore?: number
  steps?: StepDraft[]
}

/**
 * Save task rows, saying in a past-you line why the database refused a sub-task rule (SPEC §5 Tasks, Sub-tasks): a
 * step's parent that isn't mine or is a step itself, a parent that is gone, a task with steps becoming one, or more
 * than 20. The 20 limit's code (P0429) is the call limit's too, so it is told apart here, not by the code.
 */
export async function saveTasks(db: ConnectorDb, rows: TaskRow[]) {
  try {
    await db.save('tasks', rows)
  } catch (err) {
    if (!(err instanceof DbError)) throw err
    if (/at most 20 sub-tasks/i.test(err.message)) throw new Refusal(m.stepsFull)
    if (/can not have sub-tasks/i.test(err.message)) throw new Refusal(m.parentIsStep)
    if (/deleted or cancelled task can not take/i.test(err.message)) throw new Refusal(m.parentGone)
    if (/with sub-tasks can not become/i.test(err.message)) throw new Refusal(m.hasSteps)
    if (/needs a parent task/i.test(err.message)) throw new Refusal(m.stepNeedsParent)
    throw err
  }
}

/**
 * The sub-task rows for a Parent Task, at the end of its steps in the order given: title fitted like Capture, then
 * notes and day. Refused, before anything is saved, when the parent can't take them or they'd pass 20.
 */
export function stepRows(parent: TaskRow, drafts: StepDraft[], all: TaskRow[], a: Asker): TaskRow[] {
  const refusal = subtaskRefusal({ ...parent, id: 'new-step', parent_id: null }, parent, all)
  if (refusal === 'parent_is_subtask') throw new Refusal(m.parentIsStep)
  if (refusal === 'parent_gone') throw new Refusal(m.parentGone)
  if (refusal === 'no_parent') throw new Refusal(m.stepNeedsParent)
  if (subtaskCount(parent.id, all) + drafts.length > MAX_SUBTASKS) throw new Refusal(m.stepsFull)
  const made: TaskRow[] = []
  for (const draft of drafts) {
    const { title, notes } = fit(draft.title, draft.notes)
    const row = newStepRow(parent, title, [...all, ...made], a.now)
    if (!row) throw new Refusal(m.empty)
    made.push({ ...row, notes: notes?.trim() || null, due_date: draft.date ?? null })
  }
  return made
}

export async function createTask(db: ConnectorDb, a: Asker, input: TaskInput): Promise<Change> {
  const { title, notes } = fit(input.title, input.notes)
  if ((input.steps?.length ?? 0) > MAX_SUBTASKS) throw new Refusal(m.stepsFull)
  if (input.remindDaysBefore !== undefined && !input.dueBy) throw new Refusal(m.needsDueBy)
  const row = newTask({ title, notes, due_date: input.date, due_by: input.dueBy, due_by_warn_days: input.remindDaysBefore, priority: PRIORITY[input.priority ?? 'low'], reminder_time: input.reminderTime, source: 'capture' }, a.userId, a.now, a.timeZone)
  if (row === 'empty') throw new Refusal(m.empty)
  if (row === 'past') throw new Refusal(m.reminderPast)
  // The steps are worked out before anything is saved, so a refused step leaves no half-made task.
  const steps = input.steps?.length ? stepRows(row, input.steps, [row], a) : []
  await db.save('tasks', [row])
  if (steps.length) await saveTasks(db, steps)
  await tagWritten(db, a, 'task', row.id, writtenTags(title, notes))
  return {
    answer: {
      added: 'task', id: row.id, title: row.title, date: row.due_date, priority: input.priority ?? 'low', reminderTime: row.reminder_time ?? undefined,
      dueBy: row.due_by ?? undefined, remindDaysBefore: row.due_by_warn_days ?? undefined,
      steps: steps.length ? steps.map((s) => ({ id: s.id, title: s.title, date: s.due_date ?? undefined })) : undefined,
    },
    summary: steps.length ? log.addedWithSteps(shortTitle(row.title), steps.length) : log.added(log.kinds.task, shortTitle(row.title)),
  }
}

// ---------- add_steps ----------

/** Add sub-tasks to one of my open tasks, found by id or title (SPEC §10 Sub-tasks and routine editing). */
export async function addSteps(db: ConnectorDb, a: Asker, wanted: string, drafts: StepDraft[]): Promise<Change> {
  const all = await db.rows<TaskRow>('tasks')
  const parent = byIdOrName(all.filter((t) => t.status === 'open'), wanted) ?? byIdOrName(all, wanted)
  if (!parent) throw new Refusal(m.noTask(wanted))
  const steps = stepRows(parent, drafts, all, a)
  await saveTasks(db, steps)
  return {
    answer: { added: 'steps', task: parent.title, taskId: parent.id, steps: steps.map((s) => ({ id: s.id, title: s.title, date: s.due_date ?? undefined })) },
    summary: log.addedSteps(steps.length, shortTitle(parent.title)),
  }
}

// ---------- create_habit ----------

export interface HabitInput {
  title: string
  notes?: string
  weekdays?: number[]
  everyTwoWeeks?: boolean
  monthly?: boolean
  startDate?: string
  reminderTime?: string
  timerMinutes?: number
  priority?: boolean
}

/** A new habit with the habit form's defaults: every day from today, no reminder. */
async function addHabit(db: ConnectorDb, a: Asker, input: HabitInput): Promise<HabitRow> {
  const { title, notes } = fit(input.title, input.notes)
  const row = habitFrom({
    title,
    notes,
    weekdays: input.weekdays,
    week_interval: input.everyTwoWeeks ? 2 : undefined,
    monthly: input.monthly,
    start_date: input.startDate,
    notify_time: input.reminderTime,
    timer_minutes: input.timerMinutes,
    is_priority: input.priority,
  }, a.userId, a.timeZone, a.now)
  if (!row) throw new Refusal(m.empty)
  await db.save('habits', [row])
  await tagWritten(db, a, 'habit', row.id, writtenTags(title, notes))
  return row
}

export async function createHabit(db: ConnectorDb, a: Asker, input: HabitInput): Promise<Change> {
  const row = await addHabit(db, a, input)
  return {
    answer: { added: 'habit', id: row.id, title: row.title, weekdays: row.weekdays, everyTwoWeeks: row.week_interval === 2 || undefined, monthly: row.monthly || undefined, startDate: row.start_date, reminderTime: row.notify_time ?? undefined, timerMinutes: row.timer_minutes ?? undefined, priority: row.is_priority || undefined },
    summary: log.added(log.kinds.habit, shortTitle(row.title)),
  }
}

// ---------- create_routine and add_routine_step ----------

/** A step: my own words, or one of my habits by id or name. */
export interface StepInput {
  title?: string
  habit?: string
}

/** The step's words and habit, or a refusal when it names a habit I don't have. */
function stepFrom(step: StepInput, habits: HabitRow[]): { title: string; habitId: string | null } {
  if (step.habit) {
    const habit = byIdOrName(habits, step.habit)
    if (!habit) throw new Refusal(m.noHabit(step.habit))
    return { title: habit.title, habitId: habit.id }
  }
  const title = (step.title ?? '').trim()
  if (!title) throw new Refusal(m.empty)
  return { title, habitId: null }
}

export interface RoutineInput {
  title: string
  weekdays?: number[]
  everyTwoWeeks?: boolean
  monthly?: boolean
  startDate?: string
  reminderTime?: string
  steps?: StepInput[]
}

export async function createRoutine(db: ConnectorDb, a: Asker, input: RoutineInput): Promise<Change> {
  const today = todayIn(a.timeZone, a.now)
  const habits = input.steps?.some((s) => s.habit) ? await db.rows<HabitRow>('habits') : []
  const steps = (input.steps ?? []).map((s) => stepFrom(s, habits))
  const row: RoutineRow = withRoutineRules({
    ...newRoutine(a.userId, today),
    title: input.title,
    weekdays: input.weekdays ?? null,
    week_interval: input.everyTwoWeeks && !input.monthly ? 2 : 1,
    monthly: !!input.monthly && !!input.weekdays,
    start_date: input.startDate ?? today,
    notify_time: input.reminderTime ?? null,
    created_at: a.now.toISOString(),
  })
  if (!row.title) throw new Refusal(m.empty)
  const stepRows = steps.map((s, i) => newRoutineStep(row.id, i, s, a.userId, today))
  await db.save('routines', [row])
  await db.save('routine_steps', stepRows)
  await tagWritten(db, a, 'routine', row.id, hashTagsIn(input.title))
  return {
    answer: { added: 'routine', id: row.id, title: row.title, weekdays: row.weekdays ?? 'any time', everyTwoWeeks: row.week_interval === 2 || undefined, monthly: row.monthly || undefined, reminderTime: row.notify_time ?? undefined, steps: stepRows.map((s) => ({ id: s.id, title: s.title, habitId: s.habit_id ?? undefined })) },
    summary: log.added(log.kinds.routine, shortTitle(row.title)),
  }
}

export async function addRoutineStep(db: ConnectorDb, a: Asker, routineName: string, step: StepInput, place?: number): Promise<Change> {
  const [routines, steps, habits] = await Promise.all([
    db.rows<RoutineRow>('routines'),
    db.rows<RoutineStepRow>('routine_steps'),
    step.habit ? db.rows<HabitRow>('habits') : Promise.resolve([]),
  ])
  const routine = byIdOrName(routines, routineName)
  if (!routine) throw new Refusal(m.noRoutine(routineName))
  const fields = stepFrom(step, habits)
  const current = activeSteps(steps, routine.id)
  // At the end unless a place (1 = first) is given; a step already there and the ones after it move down one.
  const at = place === undefined ? current.length : Math.min(Math.max(place - 1, 0), current.length)
  const today = todayIn(a.timeZone, a.now)
  if (place === undefined || at === current.length) {
    const row = newRoutineStep(routine.id, current.length ? current[current.length - 1]!.position + 1 : 0, fields, a.userId, today)
    await db.save('routine_steps', [row])
    return added(row, routine, at)
  }
  // Made with place -1 so it is always written; the rest are written only if their place changed.
  const row = newRoutineStep(routine.id, -1, fields, a.userId, today)
  const order = [...current]
  order.splice(at, 0, row)
  await db.save('routine_steps', reordered(order))
  return added(row, routine, at)
}

const added = (row: RoutineStepRow, routine: RoutineRow, at: number): Change => ({
  answer: { added: 'routine_step', id: row.id, routine: routine.title, title: row.title, habitId: row.habit_id ?? undefined, position: at + 1 },
  summary: log.addedStep(shortTitle(row.title), shortTitle(routine.title)),
})

// ---------- add_vault_item ----------

export interface VaultInput {
  bucket: string
  title: string
  notes?: string
  rating?: number
  link?: string
  important?: boolean
}

export async function addVaultItem(db: ConnectorDb, a: Asker, input: VaultInput): Promise<Change> {
  const buckets = await db.rows<VaultBucketRow>('vault_buckets')
  const name = withoutHashTags(input.bucket)
  let bucket = buckets.find((b) => b.name.trim().toLowerCase() === name.toLowerCase())
  const madeBucket = !bucket
  if (!bucket) {
    // A bucket I don't have yet is made at the end, like + New bucket; a #word in its name becomes a tag on it.
    if (!name) throw new Refusal(m.empty)
    bucket = buildBucket(name, Math.max(-1, ...buckets.map((b) => b.position)) + 1, a.userId)
  }
  const { title, notes } = fit(input.title, input.notes)
  const row = newVaultItem(bucket.id, { title, notes, rating: input.rating, link: input.link, important: input.important }, a.userId, a.now)
  if (!row) throw new Refusal(m.empty)
  if (madeBucket) {
    await db.save('vault_buckets', [bucket])
    await tagWritten(db, a, 'vault_bucket', bucket.id, hashTagsIn(input.bucket))
  }
  await db.save('vault_items', [row])
  return {
    answer: { added: 'vault_item', id: row.id, title: row.title, bucket: bucket.name, newBucket: madeBucket || undefined },
    summary: log.addedToBucket(shortTitle(row.title), shortTitle(bucket.name)),
  }
}

// ---------- add_quest ----------

export interface QuestInput {
  title: string
  details?: string
  energy?: EnergyLevel
  time?: TimeBucket
}

export async function addQuest(db: ConnectorDb, a: Asker, input: QuestInput): Promise<Change> {
  const { title, notes } = fit(input.title, input.details)
  const row = newQuest({ title, details: notes, energy_level: input.energy, time_bucket: input.time }, a.userId, a.now)
  if (!row) throw new Refusal(m.empty)
  await db.save('quests', [row])
  await tagWritten(db, a, 'quest', row.id, writtenTags(title, notes))
  return { answer: { added: 'quest', id: row.id, title: row.title, energy: row.energy_level, time: row.time_bucket }, summary: log.added(log.kinds.quest, shortTitle(row.title)) }
}

// ---------- add_post_it ----------

export async function addPostIt(db: ConnectorDb, a: Asker, text: string, color: PostItColor): Promise<Change> {
  const row = newPostIt(toEditorHtml(text), color, await db.rows<PostItRow>('post_its'), a.userId, a.now)
  if (!row) throw new Refusal(m.empty)
  if (row.body.length > NOTES_MAX) throw new Refusal(m.tooLong)
  await db.save('post_its', [row])
  return { answer: { added: 'post_it', id: row.id, color: row.color }, summary: log.added(log.kinds.post_it, shortTitle(plainText(row.body))) }
}
