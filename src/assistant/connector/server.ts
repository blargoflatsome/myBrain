// SPEC §10 Assistant connector: the MCP server and its tools. One is made per request (the connector keeps no
// session), for the signed-in person and what they let this assistant do.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { ConnectorDb } from '@/assistant/connector/db'
import { SERVER_INSTRUCTIONS } from '@/assistant/connector/instructions'
import { getToday, listHabits, listQuests, listRoutines, listTasks, listVault, searchAll, type Asker } from '@/assistant/connector/reading'

/** What this assistant may do (SPEC §10 The consent page); seeing my things is always allowed. */
export interface Permissions {
  canWrite: boolean
  canDelete: boolean
}

const answer = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })
const READ = { readOnlyHint: true, openWorldHint: false } as const

export function createConnector(db: ConnectorDb, asker: () => Asker, permissions: Permissions): McpServer {
  const server = new McpServer({ name: 'my-brain', title: 'My Brain', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS })
  void permissions // The capture and update tools (steps 2 and 3) check it.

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

  return server
}
