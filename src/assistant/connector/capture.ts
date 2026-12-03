// SPEC §10 Assistant connector, the capture tools: an assistant adds what it sorted out of a brain dump. Each new row
// is made by the same builder the app's actions use (`src/<feature>/new*.ts`), so it gets the same defaults, size
// limits and #tags; it is saved with the assistant's sign-in. Answers name what was made (ids included, for later
// changes) and give the one-line summary for the action log; a refusal is a past-you line from messages.ts, for the
// assistant to pass on.
import type { ConnectorDb } from '@/assistant/connector/db'
import type { Asker } from '@/assistant/connector/reading'
import type { HabitRow, ItemTagRow, PostItColor, PostItRow, RoutineRow, RoutineStepRow, TaggedType, TagRow, VaultBucketRow, EnergyLevel, TimeBucket } from '@/sync/types'
import { messages } from '@/messages'
import { fitTitle, newOrphan, buildBucket } from '@/capture/capture'
import { newTask } from '@/tasks/newTask'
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

export interface TaskInput {
  title: string
  notes?: string
  date?: string
  priority?: PriorityName
  reminderTime?: string
}

export async function createTask(db: ConnectorDb, a: Asker, input: TaskInput): Promise<Change> {
  const { title, notes } = fit(input.title, input.notes)
  const row = newTask({ title, notes, due_date: input.date, priority: PRIORITY[input.priority ?? 'low'], reminder_time: input.reminderTime, source: 'capture' }, a.userId, a.now, a.timeZone)
  if (row === 'empty') throw new Refusal(m.empty)
  if (row === 'past') throw new Refusal(m.reminderPast)
  await db.save('tasks', [row])
  await tagWritten(db, a, 'task', row.id, writtenTags(title, notes))
  return {
    answer: { added: 'task', id: row.id, title: row.title, date: row.due_date, priority: input.priority ?? 'low', reminderTime: row.reminder_time ?? undefined },
    summary: log.added(log.kinds.task, shortTitle(row.title)),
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
    week_interval: input.everyTwoWeeks ? 2 : 1,
    notify_time: input.reminderTime ?? null,
    created_at: a.now.toISOString(),
  })
  if (!row.title) throw new Refusal(m.empty)
  const stepRows = steps.map((s, i) => newRoutineStep(row.id, i, s, a.userId, today))
  await db.save('routines', [row])
  await db.save('routine_steps', stepRows)
  await tagWritten(db, a, 'routine', row.id, hashTagsIn(input.title))
  return {
    answer: { added: 'routine', id: row.id, title: row.title, weekdays: row.weekdays ?? 'any time', everyTwoWeeks: row.week_interval === 2 || undefined, reminderTime: row.notify_time ?? undefined, steps: stepRows.map((s) => ({ id: s.id, title: s.title, habitId: s.habit_id ?? undefined })) },
    summary: log.added(log.kinds.routine, shortTitle(row.title)),
  }
}

export async function addRoutineStep(db: ConnectorDb, a: Asker, routineName: string, step: StepInput): Promise<Change> {
  const [routines, steps, habits] = await Promise.all([
    db.rows<RoutineRow>('routines'),
    db.rows<RoutineStepRow>('routine_steps'),
    step.habit ? db.rows<HabitRow>('habits') : Promise.resolve([]),
  ])
  const routine = byIdOrName(routines, routineName)
  if (!routine) throw new Refusal(m.noRoutine(routineName))
  const fields = stepFrom(step, habits)
  const current = activeSteps(steps, routine.id)
  const position = current.length ? current[current.length - 1]!.position + 1 : 0
  const row = newRoutineStep(routine.id, position, fields, a.userId, todayIn(a.timeZone, a.now))
  await db.save('routine_steps', [row])
  return {
    answer: { added: 'routine_step', id: row.id, routine: routine.title, title: row.title, habitId: row.habit_id ?? undefined, position: current.length + 1 },
    summary: log.addedStep(shortTitle(row.title), shortTitle(routine.title)),
  }
}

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
