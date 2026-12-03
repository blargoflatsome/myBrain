// SPEC §10 Assistant connector: the MCP server and its tools. One is made per request (the connector keeps no
// session), for the signed-in person and what they let this assistant do.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { ConnectorDb } from '@/assistant/connector/db'
import type { PostItColor } from '@/sync/types'
import { SERVER_INSTRUCTIONS } from '@/assistant/connector/instructions'
import {
  addPostIt, addQuest, addRoutineStep, addVaultItem, createHabit, createRoutine, createTask, quickCapture, Refusal,
} from '@/assistant/connector/capture'
import { messages } from '@/messages'
import { TIMER_OPTIONS } from '@/habits/rules'
import { POST_IT_COLORS } from '@/postits/rules'
import { NOTES_MAX } from '@/lib/titles'
import { getToday, listHabits, listQuests, listRoutines, listTasks, listVault, searchAll, type Asker } from '@/assistant/connector/reading'

/** What this assistant may do (SPEC §10 The consent page); seeing my things is always allowed. */
export interface Permissions {
  canWrite: boolean
  canDelete: boolean
}

const answer = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })
const READ = { readOnlyHint: true, openWorldHint: false } as const
/** The capture tools add and never remove or change what's there (SPEC §10). */
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
const refuse = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true })

// What the tools take, kept to the app's own limits (SPEC §8): titles over 500 characters move into the notes.
const title = z.string().min(1).max(NOTES_MAX)
const notes = z.string().max(NOTES_MAX).optional()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour')
const weekdays = z.array(z.number().int().min(0).max(6)).min(1).max(7)
const step = z.object({
  title: z.string().max(NOTES_MAX).optional().describe('The step in your own words'),
  habit: z.string().max(500).optional().describe("One of the user's habits, by id or name: the step completes that habit"),
}).refine((s) => !!s.title?.trim() !== !!s.habit?.trim(), 'Give title or habit, not both')

export function createConnector(db: ConnectorDb, asker: () => Asker, permissions: Permissions): McpServer {
  const server = new McpServer({ name: 'my-brain', title: 'My Brain', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS })

  /** A capture tool: refused with a past-you line when this assistant may only see my things. */
  const adding = <A,>(run: (args: A) => Promise<unknown>) => async (args: A) => {
    if (!permissions.canWrite) return refuse(messages.assistantTools.writeOff)
    try {
      return answer(await run(args))
    } catch (err) {
      if (err instanceof Refusal) return refuse(err.message)
      throw err
    }
  }

  server.registerTool('get_today', {
    title: 'Today',
    description: "What's left of the user's day: today's events, open tasks (carried-over ones included), unfinished routines and habits due today. Also gives today's date.",
    annotations: READ,
  }, async () => answer(await getToday(db, asker())))

  server.registerTool('list_tasks', {
    title: 'List tasks',
    description: "The user's tasks. today: today's list (carried-over ones included); upcoming: open tasks with a later date; undated: tasks with no date (shown as Misc. in the app); done: the 50 most recently done.",
    inputSchema: { list: z.enum(['today', 'upcoming', 'undated', 'done']).default('today') },
    annotations: READ,
  }, async ({ list }) => answer(await listTasks(db, asker(), list)))

  server.registerTool('list_habits', {
    title: 'List habits',
    description: "The user's habits with their schedule, reminder time, today's status (open, completed, missed, not_scheduled or paused) and streaks.",
    annotations: READ,
  }, async () => answer(await listHabits(db, asker())))

  server.registerTool('list_routines', {
    title: 'List routines',
    description: "The user's routines (ordered steps, some of them habits) with their schedule and whether they're done today. Check this before suggesting a habit join a routine.",
    annotations: READ,
  }, async () => answer(await listRoutines(db, asker())))

  server.registerTool('list_vault', {
    title: 'List The Vault',
    description: "The Vault holds the user's named lists (buckets), like Shopping list or Movies to watch. With no bucket, lists the buckets; with a bucket name, lists its items.",
    inputSchema: { bucket: z.string().max(200).optional().describe('A bucket name, any case') },
    annotations: READ,
  }, async ({ bucket }) => answer(await listVault(db, bucket)))

  server.registerTool('list_quests', {
    title: 'List quests',
    description: "The user's quests: projects and ideas for when they're bored, with the energy and time each needs.",
    annotations: READ,
  }, async () => answer(await listQuests(db)))

  server.registerTool('search', {
    title: 'Search My Brain',
    description: 'Finds tasks, habits, routines, events, Vault items and buckets, quests, Orphans and Post Its containing every word given. The journal is not searched.',
    inputSchema: { query: z.string().min(1).max(200) },
    annotations: READ,
  }, async ({ query }) => answer(await searchAll(db, asker(), query)))

  // ---------- Capture and sorting (SPEC §10; need Add and change) ----------

  server.registerTool('quick_capture', {
    title: 'Save to Orphans',
    description: "Saves a thought to Orphans, the user's inbox of things to sort later. Use it for anything from a brain dump you couldn't place after asking, rather than guessing.",
    inputSchema: { text: z.string().min(1).max(NOTES_MAX) },
    annotations: ADD,
  }, adding(({ text }) => quickCapture(db, asker(), text)))

  server.registerTool('create_task', {
    title: 'Add a task',
    description: 'Adds a task. No date puts it on the undated (Misc.) list. A reminder time is kept only for a high priority task with a date. #words in the title become tags.',
    inputSchema: {
      title,
      notes,
      date: date.optional().describe("The day it's for, in the user's time zone"),
      priority: z.enum(['low', 'medium', 'high']).default('low'),
      reminderTime: time.optional().describe('A full-screen reminder that day; high priority tasks with a date only'),
    },
    annotations: ADD,
  }, adding((args) => createTask(db, asker(), args)))

  server.registerTool('create_habit', {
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
  }, adding((args) => createHabit(db, asker(), args)))

  server.registerTool('create_routine', {
    title: 'Add a routine',
    description: 'Adds a routine: steps run in order, each the step in words or one of the user\'s habits. No weekdays means it runs any time (no schedule, no reminder). Check list_routines first so it isn\'t a copy.',
    inputSchema: {
      title,
      weekdays: weekdays.optional().describe('0 = Sunday … 6 = Saturday; any time when left out'),
      everyTwoWeeks: z.boolean().optional(),
      reminderTime: time.optional().describe('Scheduled routines only'),
      steps: z.array(step).max(50).optional(),
    },
    annotations: ADD,
  }, adding((args) => createRoutine(db, asker(), args)))

  server.registerTool('add_routine_step', {
    title: 'Add a step to a routine',
    description: "Adds a step to the end of one of the user's routines: the step in words, or one of their habits.",
    inputSchema: { routine: z.string().min(1).max(500).describe('The routine, by id or name'), step },
    annotations: ADD,
  }, adding(({ routine, step: s }) => addRoutineStep(db, asker(), routine, s)))

  server.registerTool('add_vault_item', {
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
  }, adding((args) => addVaultItem(db, asker(), args)))

  server.registerTool('add_quest', {
    title: 'Add a quest',
    description: 'Adds a quest: a project or idea for when the user is bored. Energy: ugh (a chore), fun, needs_setup or medicated (only when medicated). Time: 30m, 2h, half_day or full_day. Ugh and 30m when left out.',
    inputSchema: {
      title,
      details: notes,
      energy: z.enum(['ugh', 'fun', 'needs_setup', 'medicated']).optional(),
      time: z.enum(['30m', '2h', 'half_day', 'full_day']).optional(),
    },
    annotations: ADD,
  }, adding((args) => addQuest(db, asker(), args)))

  server.registerTool('add_post_it', {
    title: 'Add a Post It',
    description: 'Adds a Post It, a quick note on the Dashboard, in front of the others.',
    inputSchema: { text: z.string().min(1).max(NOTES_MAX), color: z.enum(POST_IT_COLORS as [PostItColor, ...PostItColor[]]).default('yellow') },
    annotations: ADD,
  }, adding(({ text, color }) => addPostIt(db, asker(), text, color)))

  return server
}
