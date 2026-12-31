// SPEC §10 Assistant connector: the MCP server and its tools. One is made per request (the connector keeps no
// session), for the signed-in person and what they let this assistant do.
import { McpServer, type ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { AnySchema, ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js'
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { DbError, type ConnectorDb } from '@/assistant/connector/db'
import type { PostItColor } from '@/sync/types'
import { SERVER_INSTRUCTIONS } from '@/assistant/connector/instructions'
import {
  addPostIt, addQuest, addRoutineStep, addSteps, addVaultItem, createHabit, createRoutine, createTask, quickCapture, Refusal, type Change,
} from '@/assistant/connector/capture'
import { checkInHabit, completeTask, deleteItem, getItem, ITEM_KINDS, updateItem, WRITING_KINDS } from '@/assistant/connector/changes'
import { messages } from '@/messages'
import { TIMER_OPTIONS } from '@/habits/rules'
import { POST_IT_COLORS } from '@/postits/rules'
import { NOTES_MAX } from '@/lib/titles'
import { BLOCKED_REASON_MAX, WARN_DAYS, WARN_DAYS_DEFAULT } from '@/tasks/rules'
import { getToday, listHabits, listQuests, listRoutines, listTasks, listVault, searchAll, type Asker, type TaskList } from '@/assistant/connector/reading'

/** What this assistant may do (SPEC §10 The consent page); seeing my things is always allowed. */
export interface Permissions {
  canWrite: boolean
  canDelete: boolean
}

const answer = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })
const READ = { readOnlyHint: true, openWorldHint: false } as const
/** The capture tools add and never remove or change what's there (SPEC §10). */
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
/** Crossing off, checking in and changing: done again, they change nothing more. */
const CHANGE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const
/** Deleting: marked destructive so the assistant asks me first (SPEC §10). */
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const
const refuse = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true })

// What the tools take, kept to the app's own limits (SPEC §8): titles over 500 characters move into the notes.
const title = z.string().min(1).max(NOTES_MAX)
const notes = z.string().max(NOTES_MAX).optional()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour')
const warnDays = z.number().int().refine((n) => (WARN_DAYS as readonly number[]).includes(n), `One of ${WARN_DAYS.join(', ')}`)
  .describe(`Days before dueBy for its early bell, one of ${WARN_DAYS.join(', ')}; 0 for none, ${WARN_DAYS_DEFAULT} when left out`)
const weekdays = z.array(z.number().int().min(0).max(6)).min(1).max(7)
const step = z.object({
  title: z.string().max(NOTES_MAX).optional().describe('The step in your own words'),
  habit: z.string().max(500).optional().describe("One of the user's habits, by id or name: the step completes that habit"),
}).refine((s) => !!s.title?.trim() !== !!s.habit?.trim(), 'Give title or habit, not both')

const subStep = z.object({
  title: z.string().min(1).max(NOTES_MAX).describe('The step in your own words'),
  notes,
  date: date.optional().describe("The day it's for, in the user's time zone (leave out to keep it unscheduled)"),
})

export function createConnector(db: ConnectorDb, asker: () => Asker, permissions: Permissions): McpServer {
  const server = new McpServer({ name: 'my-brain', title: 'My Brain', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS })

  /** Tools wait here until all are known: the SDK lists them in the order they're registered, and they go A to Z (SPEC §10). */
  const waiting = new Map<string, () => void>()
  const tool = <Input extends undefined | ZodRawShapeCompat | AnySchema = undefined>(
    name: string,
    config: { title: string; description: string; inputSchema?: Input; annotations: ToolAnnotations },
    run: ToolCallback<Input>,
  ) => {
    waiting.set(name, () => server.registerTool(name, config, run))
  }

  /**
   * Every tool call is counted first: at most 300 an hour per assistant and 1,000 a day per person (SPEC §10 Rules);
   * past that, the call is refused with a past-you line. A refusal from the tool itself is passed on the same way.
   */
  const limited = <A>(run: (args: A) => Promise<unknown>) => async (args: A) => {
    try {
      await db.call('assistant_call')
      return answer(await run(args))
    } catch (err) {
      if (err instanceof DbError && err.code === 'P0429') return refuse(messages.assistantTools.limit)
      if (err instanceof Refusal) return refuse(err.message)
      throw err
    }
  }

  /**
   * A tool that changes things: refused when this assistant may not (Add and change, or Delete), and each change is
   * recorded with the tool and its one-line summary (SPEC §10 Rules).
   */
  const changing = <A>(tool: string, needs: 'write' | 'delete', run: (args: A) => Promise<Change>) => limited(async (args: A) => {
    if (needs === 'write' && !permissions.canWrite) throw new Refusal(messages.assistantTools.writeOff)
    if (needs === 'delete' && !permissions.canDelete) throw new Refusal(messages.assistantTools.deleteOff)
    const { answer: result, summary } = await run(args)
    if (summary) await db.call('assistant_log', { tool, summary })
    return result
  })
  const adding = <A>(tool: string, run: (args: A) => Promise<Change>) => changing(tool, 'write', run)

  tool('get_today', {
    title: 'Today',
    description: "What's left of the user's day: today's events, open tasks (carried-over ones included), unfinished routines and habits due today. Also gives today's date.",
    annotations: READ,
  }, limited(() => getToday(db, asker())))

  tool('list_tasks', {
    title: 'List tasks',
    description: "The user's tasks. today: today's list (carried-over ones and ones near their due-by deadline included); upcoming: open tasks with a later date; undated: tasks with no date (shown as Misc. in the app); blocked: tasks paused because they wait on something, with why (they are in none of the other open lists); done: the 50 most recently done.",
    inputSchema: { list: z.enum(['today', 'upcoming', 'undated', 'blocked', 'done']).default('today') },
    annotations: READ,
  }, limited(({ list }: { list: TaskList }) => listTasks(db, asker(), list)))

  tool('list_habits', {
    title: 'List habits',
    description: "The user's habits with their schedule, reminder time, today's status (open, completed, missed, not_scheduled or paused) and streaks.",
    annotations: READ,
  }, limited(() => listHabits(db, asker())))

  tool('list_routines', {
    title: 'List routines',
    description: "The user's routines (ordered steps, some of them habits) with their schedule and whether they're done today. Check this before suggesting a habit join a routine.",
    annotations: READ,
  }, limited(() => listRoutines(db, asker())))

  tool('list_vault', {
    title: 'List The Vault',
    description: "The Vault holds the user's named lists (buckets), like Shopping list or Movies to watch. With no bucket, lists the buckets; with a bucket name, lists its items.",
    inputSchema: { bucket: z.string().max(200).optional().describe('A bucket name, any case') },
    annotations: READ,
  }, limited(({ bucket }: { bucket?: string }) => listVault(db, bucket)))

  tool('list_quests', {
    title: 'List quests',
    description: "The user's quests: projects and ideas for when they're bored, with the energy and time each needs.",
    annotations: READ,
  }, limited(() => listQuests(db)))

  tool('search', {
    title: 'Search My Brain',
    description: 'Finds tasks, habits, routines, events, Vault items and buckets, quests, Orphans and Post Its containing every word given. The journal is not searched.',
    inputSchema: { query: z.string().min(1).max(200) },
    annotations: READ,
  }, limited(({ query }: { query: string }) => searchAll(db, asker(), query)))

  tool('get_item', {
    title: 'Read one item in full',
    description: "One of the user's things with its whole notes, by kind and id (from the list tools or search; a step is a task). The list tools show only the first 300 characters of notes, without formatting, ending in … when there is more. Notes come as they are stored: HTML when formatted (p, strong, em, u, s, h2, h3, ul, ol, li, blockquote, a, and checklists), or plain text. A quest's details are its notes. For a post_it or orphan, title is its whole text.",
    inputSchema: { kind: z.enum(WRITING_KINDS), id: z.string().min(1).max(500) },
    annotations: READ,
  }, limited(({ kind, id }: { kind: (typeof WRITING_KINDS)[number]; id: string }) => getItem(db, kind, id)))

  // ---------- Capture and sorting (SPEC §10; need Add and change) ----------

  tool('quick_capture', {
    title: 'Save to Orphans',
    description: "Saves a thought to Orphans, the user's inbox of things to sort later. Use it for anything from a brain dump you couldn't place after asking, rather than guessing.",
    inputSchema: { text: z.string().min(1).max(NOTES_MAX) },
    annotations: ADD,
  }, adding('quick_capture', ({ text }: { text: string }) => quickCapture(db, asker(), text)))

  tool('create_task', {
    title: 'Add a task',
    description: 'Adds a task. No date puts it on the undated (Misc.) list. A reminder time is kept only for a high priority task with a date. dueBy is a deadline, separate from date (the day it is planned for): use it when something must be done by a day. The task joins Today the day before, with an early bell and an alert on the day. #words in the title become tags. Give steps to make it a project: each step is a sub-task of it (title, optional notes and date), at most 20, in the order given. Use this to turn a brainstorm into a task with its steps.',
    inputSchema: {
      title,
      notes,
      date: date.optional().describe("The day it's for, in the user's time zone"),
      priority: z.enum(['low', 'medium', 'high']).default('low'),
      reminderTime: time.optional().describe('A full-screen reminder that day; high priority tasks with a date only'),
      dueBy: date.optional().describe('The day it must be done by'),
      remindDaysBefore: warnDays.optional(),
      steps: z.array(subStep).max(20).optional(),
    },
    annotations: ADD,
  }, adding('create_task', (args: Parameters<typeof createTask>[2]) => createTask(db, asker(), args)))

  tool('add_steps', {
    title: 'Add steps to a task',
    description: "Adds steps (sub-tasks) to the end of one of the user's open tasks, by id or exact title: each a title with optional notes and date. A task holds 20 steps at most, and a step can't have steps of its own.",
    inputSchema: { task: z.string().min(1).max(500).describe('The task, by id or title'), steps: z.array(subStep).min(1).max(20) },
    annotations: ADD,
  }, adding('add_steps', ({ task, steps }: { task: string; steps: Parameters<typeof addSteps>[3] }) => addSteps(db, asker(), task, steps)))

  tool('create_habit', {
    title: 'Add a habit',
    description: 'Adds a habit. Unless chosen: every day from today, no reminder. A timer (minutes to do it after the reminder) needs a reminder time. Priority habits get the full-screen reminder. Check list_habits first so it isn\'t a copy.',
    inputSchema: {
      title,
      notes,
      weekdays: weekdays.optional().describe('0 = Sunday … 6 = Saturday; every day when left out'),
      everyTwoWeeks: z.boolean().optional(),
      monthly: z.boolean().optional().describe("Every month on the start date's day"),
      startDate: date.optional().describe('Today or later; today when left out'),
      reminderTime: time.optional(),
      timerMinutes: z.number().int().refine((n) => (TIMER_OPTIONS as readonly number[]).includes(n), `One of ${TIMER_OPTIONS.join(', ')}`).optional(),
      priority: z.boolean().optional(),
    },
    annotations: ADD,
  }, adding('create_habit', (args: Parameters<typeof createHabit>[2]) => createHabit(db, asker(), args)))

  tool('create_routine', {
    title: 'Add a routine',
    description: 'Adds a routine: steps run in order, each the step in words or one of the user\'s habits. No weekdays means it runs any time (no schedule, no reminder). Check list_routines first so it isn\'t a copy.',
    inputSchema: {
      title,
      weekdays: weekdays.optional().describe('0 = Sunday … 6 = Saturday; any time when left out'),
      everyTwoWeeks: z.boolean().optional(),
      monthly: z.boolean().optional().describe("Every month on the start date's day (weekdays still needed, as for habits)"),
      startDate: date.optional().describe('When it starts; today when left out'),
      reminderTime: time.optional().describe('Scheduled routines only'),
      steps: z.array(step).max(50).optional(),
    },
    annotations: ADD,
  }, adding('create_routine', (args: Parameters<typeof createRoutine>[2]) => createRoutine(db, asker(), args)))

  tool('add_routine_step', {
    title: 'Add a step to a routine',
    description: "Adds a step to one of the user's routines, at the end unless a position is given: the step in words, or one of their habits.",
    inputSchema: {
      routine: z.string().min(1).max(500).describe('The routine, by id or name'),
      step,
      position: z.number().int().min(1).max(50).optional().describe('Its place in the routine, 1 = first; later steps move down'),
    },
    annotations: ADD,
  }, adding('add_routine_step', ({ routine, step: s, position }: { routine: string; step: { title?: string; habit?: string }; position?: number }) => addRoutineStep(db, asker(), routine, s, position)))

  tool('add_vault_item', {
    title: 'Save to The Vault',
    description: 'Saves an item to a Vault bucket, by the bucket\'s name (any case). A bucket the user doesn\'t have is made, so check list_vault for the right name first.',
    inputSchema: {
      bucket: z.string().min(1).max(200),
      title,
      notes,
      rating: z.number().int().min(1).max(5).optional(),
      link: z.string().max(2000).optional().describe('A web address or a place'),
      important: z.boolean().optional(),
    },
    annotations: ADD,
  }, adding('add_vault_item', (args: Parameters<typeof addVaultItem>[2]) => addVaultItem(db, asker(), args)))

  tool('add_quest', {
    title: 'Add a quest',
    description: 'Adds a quest: a project or idea for when the user is bored. Energy: ugh (a chore), fun, needs_setup or medicated (only when medicated). Time: 30m, 2h, half_day or full_day. Ugh and 30m when left out. #words in the title or details become tags.',
    inputSchema: {
      title,
      details: notes,
      energy: z.enum(['ugh', 'fun', 'needs_setup', 'medicated']).optional(),
      time: z.enum(['30m', '2h', 'half_day', 'full_day']).optional(),
    },
    annotations: ADD,
  }, adding('add_quest', (args: Parameters<typeof addQuest>[2]) => addQuest(db, asker(), args)))

  tool('add_post_it', {
    title: 'Add a Post It',
    description: 'Adds a Post It, a quick note on the Dashboard, in front of the others.',
    inputSchema: { text: z.string().min(1).max(NOTES_MAX), color: z.enum(POST_IT_COLORS as [PostItColor, ...PostItColor[]]).default('yellow') },
    annotations: ADD,
  }, adding('add_post_it', ({ text, color }: { text: string; color: PostItColor }) => addPostIt(db, asker(), text, color)))

  // ---------- Updating (SPEC §10; need Add and change, and Delete for delete_item) ----------

  const thing = z.string().min(1).max(500)

  tool('complete_task', {
    title: 'Cross off a task',
    description: 'Crosses off one of the user\'s open tasks or steps (sub-tasks), by id (from list_tasks, get_today or search) or exact title. Crossing off a task also crosses off its open steps. A task already done is left as it is.',
    inputSchema: { task: thing.describe('The task, by id or title') },
    annotations: CHANGE,
  }, changing('complete_task', 'write', ({ task }: { task: string }) => completeTask(db, asker(), task)))

  tool('check_in_habit', {
    title: 'Check in a habit',
    description: 'Checks in one of the user\'s habits for today, by id or name, exactly like checking it off in the app (it counts toward the streak). Refused when the habit isn\'t due today or today\'s chance has gone.',
    inputSchema: { habit: thing.describe('The habit, by id or name') },
    annotations: CHANGE,
  }, changing('check_in_habit', 'write', ({ habit }: { habit: string }) => checkInHabit(db, asker(), habit)))

  tool('update_item', {
    title: 'Change something',
    description: [
      'Changes one of the user\'s things by kind and id (ids come from the list tools and search). Only the fields given change.',
      'task (or a step of one, a sub-task): title, notes, date (null: undated), priority (not for a step: it uses its task\'s), reminderTime (high priority with a date only; null: none), dueBy (the day it must be done by, separate from date; null: none; not for a step), remindDaysBefore (its early bell; 0: none), includeInQuests (can be drawn as a quest), blocked (true pauses an open task that waits on something, with its steps, until it is false again), blockedReason (what it waits on), position (a step only: its place among its task\'s open steps, 1 = first).',
      'habit: title, notes, reminderTime (null: none), highPriority.',
      'routine: title, weekdays (0 = Sunday … 6 = Saturday; null: runs any time, which has no reminder), everyTwoWeeks, monthly (every month on the start date\'s day), startDate, reminderTime (null: none).',
      'routine_step: title (a step in words, not a habit), position (1 = first), habit (a habit by id or name to make it that habit; null: a plain step again).',
      'vault_item: title, notes, rating (null: none), link (null: none), important, checked (checklist buckets).',
      'quest: title, notes (its details), energy, time. post_it: title (its text), color. orphan: title (its text).',
      'notes replace all the notes there: read them in full with get_item first, change only what the user asked for, and send the whole back in the same format (HTML stays HTML), or the rest is lost. A post_it keeps only its words, not its formatting, when its text changes.',
      '#words in a new title or notes become tags on a task, habit, routine or quest.',
    ].join(' '),
    inputSchema: {
      kind: z.enum(ITEM_KINDS),
      id: thing,
      title: title.optional(),
      notes,
      date: date.nullable().optional(),
      priority: z.enum(['low', 'medium', 'high']).optional(),
      reminderTime: time.nullable().optional(),
      dueBy: date.nullable().optional(),
      remindDaysBefore: warnDays.optional(),
      includeInQuests: z.boolean().optional(),
      blocked: z.boolean().optional(),
      blockedReason: z.string().max(BLOCKED_REASON_MAX).optional(),
      position: z.number().int().min(1).max(50).optional(),
      weekdays: weekdays.nullable().optional(),
      everyTwoWeeks: z.boolean().optional(),
      monthly: z.boolean().optional(),
      startDate: date.optional(),
      habit: z.string().min(1).max(500).nullable().optional(),
      highPriority: z.boolean().optional(),
      rating: z.number().int().min(1).max(5).nullable().optional(),
      link: z.string().max(2000).nullable().optional(),
      important: z.boolean().optional(),
      checked: z.boolean().optional(),
      energy: z.enum(['ugh', 'fun', 'needs_setup', 'medicated']).optional(),
      time: z.enum(['30m', '2h', 'half_day', 'full_day']).optional(),
      color: z.enum(POST_IT_COLORS as [PostItColor, ...PostItColor[]]).optional(),
    },
    annotations: CHANGE,
  }, changing('update_item', 'write', ({ kind, id, ...changes }: { kind: (typeof ITEM_KINDS)[number]; id: string } & Parameters<typeof updateItem>[4]) => updateItem(db, asker(), kind, id, changes)))

  tool('delete_item', {
    title: 'Delete something',
    description: 'Deletes one of the user\'s things by kind and id. Ask the user first and only delete what they clearly asked for. Deleting a habit also takes it out of any routine.',
    inputSchema: { kind: z.enum(ITEM_KINDS), id: thing },
    annotations: DELETE,
  }, changing('delete_item', 'delete', ({ kind, id }: { kind: (typeof ITEM_KINDS)[number]; id: string }) => deleteItem(db, asker(), kind, id)))

  for (const name of [...waiting.keys()].sort()) waiting.get(name)!()
  return server
}
