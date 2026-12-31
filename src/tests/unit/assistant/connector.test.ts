import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleMcp, permissionsOf, type Caller } from '@/assistant/connector/http'
import { DbError, type ConnectorDb, type RowFilter } from '@/assistant/connector/db'
import { messages } from '@/messages'
import { tagIdFor } from '@/tags/rules'
import { logIdFor } from '@/sync/ids'

// SPEC §10 Assistant connector: the /mcp endpoint, run through the real MCP transport with a fake database.
const ENV = { supabaseUrl: 'https://project.supabase.co', supabaseAnonKey: 'anon' }
const ME = 'user-1'
const NOW = new Date('2026-12-02T15:00:00Z') // 10:00 am in New York, Wednesday

type Tables = Record<string, Record<string, unknown>[]>

/** The connector's database, with the server's call limit (`limitReached`) and action log (`tables.assistant_actions`). */
function fakeDb(tables: Tables, grant: Record<string, unknown>[] = [], { limitReached = false } = {}): ConnectorDb {
  return {
    async rows<T>(table: string, options: RowFilter = {}) {
      const rows = (tables[table] ?? []).filter((r) =>
        !r.deleted_at
        && (!options.since || String(r[options.since.column]) >= options.since.value)
        && (!options.eq || r[options.eq.column] === options.eq.value))
      return rows as T[]
    },
    async save<T extends { id: string }>(table: string, rows: T[]) {
      const list = (tables[table] ??= [])
      for (const r of rows) {
        const at = list.findIndex((x) => x.id === r.id)
        if (at >= 0) list[at] = { ...r }
        else list.push({ ...r })
      }
    },
    async call<T>(fn: string, args: Record<string, unknown> = {}) {
      if (fn === 'assistant_grant') return grant as T
      if (fn === 'assistant_call') {
        if (limitReached) throw new DbError('Too many calls from this assistant this hour', 'P0429')
        return undefined as T
      }
      if (fn === 'assistant_log') {
        ;(tables.assistant_actions ??= []).push(args)
        return undefined as T
      }
      throw new Error(`unexpected ${fn}`)
    },
  }
}

const caller = (db: ConnectorDb) => async (): Promise<Caller> => ({ userId: ME, clientId: 'claude', db })

function rpc(method: string, params: Record<string, unknown> = {}) {
  return new Request('https://brain.example/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer token' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
}

async function callToolRaw(db: ConnectorDb, name: string, args: Record<string, unknown> = {}) {
  const res = await handleMcp(rpc('tools/call', { name, arguments: args }), ENV, caller(db))
  const body = (await res.json()) as { result: { content: { text: string }[]; isError?: boolean } }
  return { text: body.result.content[0]!.text, isError: !!body.result.isError }
}

async function callTool(db: ConnectorDb, name: string, args: Record<string, unknown> = {}) {
  const { text } = await callToolRaw(db, name, args)
  return JSON.parse(text)
}

const row = (fields: Record<string, unknown>) => ({ deleted_at: null, user_id: ME, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...fields })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('SPEC §10 Assistant connector: signing in', () => {
  it('a request without an assistant sign-in gets 401 pointing at the protected resource metadata', async () => {
    const res = await handleMcp(rpc('tools/list'), ENV, async () => null)
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata="https://brain.example/.well-known/oauth-protected-resource/mcp"')
  })

  it('a disconnected assistant is refused, so it has to sign in and be allowed again', async () => {
    const res = await handleMcp(rpc('tools/list'), ENV, caller(fakeDb({}, [{ can_write: true, can_delete: false, ended: true }])))
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain('error="invalid_token"')
  })

  it.each([
    ['no choice saved (let straight through): see only', [], { canWrite: false, canDelete: false }],
    ['my saved choice', [{ can_write: true, can_delete: true, ended: false }], { canWrite: true, canDelete: true }],
    ['disconnected', [{ can_write: true, can_delete: false, ended: true }], null],
  ])('what the assistant may do: %s', async (_, grant, expected) => {
    expect(await permissionsOf(fakeDb({}, grant))).toEqual(expected)
  })
})

describe('SPEC §10 Assistant connector: reading tools', () => {
  const tables: Tables = {
    profiles: [row({ id: 'p', timezone: 'America/New_York' })],
    tasks: [
      row({ id: 't-today', title: 'Call the dentist about the bill', due_date: '2026-12-02', status: 'open', priority: 3, source: 'manual' }),
      row({ id: 't-old', title: 'Return library book', due_date: '2026-11-29', status: 'open', priority: 1, source: 'manual' }),
      row({ id: 't-later', title: 'Renew passport', due_date: '2026-12-20', status: 'open', priority: 1, source: 'manual' }),
      row({ id: 't-gone', title: 'Deleted task', due_date: '2026-12-02', status: 'open', source: 'manual', deleted_at: '2026-12-01T00:00:00Z' }),
    ],
    habits: [row({ id: 'h-teeth', title: 'Brush teeth', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', week_interval: 1, current_streak: 4, best_streak: 9 })],
    habit_logs: [],
    habit_pauses: [],
    routines: [row({ id: 'r-evening', title: 'Evening routine', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', week_interval: 1 })],
    routine_steps: [row({ id: 's1', routine_id: 'r-evening', position: 1, title: 'Wash face', start_date: '2026-11-01' })],
    routine_runs: [],
    events: [],
    event_invites: [],
    vault_buckets: [row({ id: 'b-shop', name: 'Shopping list', position: 0, checkable: true, is_default: true }), row({ id: 'b-movies', name: 'Movies', position: 1 })],
    vault_items: [row({ id: 'v1', bucket_id: 'b-shop', title: 'Milk', checked: true }), row({ id: 'v2', bucket_id: 'b-shop', title: 'Toothpaste' })],
    quests: [],
    item_tags: [],
    inbox: [row({ id: 'o1', body: 'Look into a cheaper dental plan' })],
    post_its: [row({ id: 'p1', body: '<p>Dentist <strong>Thursday</strong></p>', color: 'yellow', position: 0 })],
  }

  it("get_today lists what's left of my day in my time zone, carried-over tasks included and deleted ones left out", async () => {
    const day = await callTool(fakeDb(tables), 'get_today')
    expect(day.today).toBe('2026-12-02')
    expect(day.left.map((r: { id: string }) => r.id)).toEqual(['t-today', 't-old', 'r-evening', 'h-teeth'])
    expect(day.left[1]).toMatchObject({ kind: 'task', carriedOverDays: 3 })
  })

  it('list_vault finds a bucket by name in any case, unchecked items first', async () => {
    const vault = await callTool(fakeDb(tables), 'list_vault', { bucket: 'shopping LIST' })
    expect(vault.bucket).toMatchObject({ id: 'b-shop', name: 'Shopping list' })
    expect(vault.items.map((i: { title: string }) => i.title)).toEqual(['Toothpaste', 'Milk'])
  })

  it('list_routines shows each routine with its steps, so the assistant can suggest where a habit fits', async () => {
    const { routines } = await callTool(fakeDb(tables), 'list_routines')
    expect(routines[0]).toMatchObject({ id: 'r-evening', schedule: 'every day', scheduledToday: true, steps: [{ title: 'Wash face' }] })
  })

  it('search finds tasks, Orphans and Post Its by every word given', async () => {
    const found = await callTool(fakeDb(tables), 'search', { query: 'dent' })
    expect(found.results.map((r: { kind: string; id: string }) => `${r.kind}:${r.id}`).sort()).toEqual(['orphan:o1', 'post_it:p1', 'task:t-today'])
  })
})

describe('SPEC §10 Assistant connector: capture tools', () => {
  const MAY_WRITE = [{ can_write: true, can_delete: false, ended: false }]
  const LONG = 'Remember to ask the landlord about the leaking tap in the upstairs bathroom before the end of the month, and also check whether the boiler service is still booked for next week because the reminder email never arrived and I am not sure it went through properly at all.'
  const LINK = 'https://example.com/a/really/long/pasted/link/that/never/breaks/anywhere/because/it/has/no/spaces/at/all/and/keeps/going/and/going/until/it/is/well/past/the/edge?with=query&and=more'
  let tables: Tables
  const db = (grant = MAY_WRITE) => fakeDb(tables, grant)

  beforeEach(() => {
    tables = {
      profiles: [row({ id: 'p', timezone: 'America/New_York' })],
      tasks: [],
      tags: [],
      item_tags: [],
      habits: [row({ id: 'h-teeth', title: 'Brush teeth', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', week_interval: 1 })],
      routines: [row({ id: 'r-evening', title: 'Evening routine', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', week_interval: 1 })],
      routine_steps: [
        row({ id: 's1', routine_id: 'r-evening', position: 0, title: 'Wash face', start_date: '2026-11-01' }),
        row({ id: 's2', routine_id: 'r-evening', position: 4, title: 'Read', start_date: '2026-11-01' }),
        row({ id: 's-gone', routine_id: 'r-evening', position: 9, title: 'Removed step', start_date: '2026-11-01', deleted_at: '2026-11-20T00:00:00Z' }),
      ],
      vault_buckets: [row({ id: 'b-shop', name: 'Shopping list', position: 0 }), row({ id: 'b-movies', name: 'Movies', position: 3 })],
      vault_items: [],
      quests: [],
      inbox: [],
      post_its: [row({ id: 'p1', body: '<p>Dentist</p>', color: 'yellow', position: 0 })],
    }
  })

  const saved = (table: string, id: string) => tables[table]!.find((r) => r.id === id)

  it('the tools are listed A to Z by name', async () => {
    const res = await handleMcp(rpc('tools/list'), ENV, caller(db()))
    const { result } = (await res.json()) as { result: { tools: { name: string }[] } }
    const names = result.tools.map((t) => t.name)
    expect(names).toContain('get_today')
    expect(names).toEqual([...names].sort())
  })

  it('the capture tools are marked as adding: not read-only and not destructive', async () => {
    const res = await handleMcp(rpc('tools/list'), ENV, caller(db()))
    const { result } = (await res.json()) as { result: { tools: { name: string; annotations: Record<string, boolean> }[] } }
    const capture = result.tools.filter((t) => ['quick_capture', 'create_task', 'create_habit', 'create_routine', 'add_routine_step', 'add_vault_item', 'add_quest', 'add_post_it'].includes(t.name))
    expect(capture).toHaveLength(8)
    for (const t of capture) expect(t.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false })
  })

  it.each([
    ['quick_capture', { text: 'Dentist plan' }],
    ['create_task', { title: 'Call the dentist' }],
    ['create_habit', { title: 'Floss' }],
    ['create_routine', { title: 'Morning' }],
    ['add_routine_step', { routine: 'Evening routine', step: { title: 'Floss' } }],
    ['add_vault_item', { bucket: 'Movies', title: 'Arrival' }],
    ['add_quest', { title: 'Build a birdhouse' }],
    ['add_post_it', { text: 'Buy stamps' }],
    ['add_steps', { task: 'Paint the room', steps: [{ title: 'x' }] }],
  ])('%s is refused, saving nothing, when Add and change is off', async (name, args) => {
    const before = JSON.stringify(tables)
    const reply = await callToolRaw(db([{ can_write: false, can_delete: false, ended: false }]), name, args)
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.writeOff })
    expect(JSON.stringify(tables)).toBe(before)
  })

  it('quick_capture saves the words to Orphans and answers with the new id', async () => {
    const reply = await callTool(db(), 'quick_capture', { text: `  ${LONG}\n\n${LINK}  ` })
    expect(saved('inbox', reply.id)).toMatchObject({ user_id: ME, body: `${LONG}\n\n${LINK}`, deleted_at: null })
  })

  it('create_task starts as the app does: low priority, undated, from capture, open', async () => {
    const reply = await callTool(db(), 'create_task', { title: 'Call the dentist' })
    expect(saved('tasks', reply.id)).toMatchObject({ user_id: ME, title: 'Call the dentist', priority: 1, due_date: null, reminder_time: null, status: 'open', source: 'capture', deleted_at: null })
  })

  it('create_task keeps the title to one line of 500 characters, moving the rest into the notes', async () => {
    const title = `${LONG} ${LONG} ${LONG}`
    const reply = await callTool(db(), 'create_task', { title: `${title}\n${LINK}`, notes: 'Bring the letter' })
    const task = saved('tasks', reply.id)!
    expect((task.title as string).length).toBeLessThanOrEqual(500)
    expect(task.notes).toBe(`${title}\n${LINK}\n\nBring the letter`)
  })

  it.each([
    ['a High task with a date keeps it', { priority: 'high', date: '2026-12-03' }, '18:30'],
    ['a Medium task drops it', { priority: 'medium', date: '2026-12-03' }, null],
    ['a High task with no date drops it', { priority: 'high' }, null],
  ])('create_task reminder time: %s', async (_, fields, expected) => {
    const reply = await callTool(db(), 'create_task', { title: 'Renew passport', reminderTime: '18:30', ...fields })
    expect(saved('tasks', reply.id)!.reminder_time).toBe(expected)
  })

  it('create_task refuses a reminder whose time has already gone today, saving nothing', async () => {
    const reply = await callToolRaw(db(), 'create_task', { title: 'Call the bank', priority: 'high', date: '2026-12-02', reminderTime: '09:00' })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.reminderPast })
    expect(tables.tasks).toEqual([])
  })

  it('create_task makes a #word in the title a tag on the task and takes it out of the title', async () => {
    const reply = await callTool(db(), 'create_task', { title: 'Book flights #travel' })
    expect(saved('tasks', reply.id)!.title).toBe('Book flights')
    const tagId = tagIdFor(ME, 'travel')
    expect(saved('tags', tagId)).toMatchObject({ name: 'travel', user_id: ME })
    expect(tables.item_tags).toEqual([expect.objectContaining({ tag_id: tagId, item_type: 'task', item_id: reply.id })])
  })

  it('create_task refuses notes past the 20,000-character limit once the long title moves into them', async () => {
    const reply = await callToolRaw(db(), 'create_task', { title: `Plan\n${'x'.repeat(15000)}`, notes: 'y'.repeat(15000) })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.tooLong })
    expect(tables.tasks).toEqual([])
  })

  it("create_habit gets the habit form's defaults: every day from today in my time zone, no reminder or timer", async () => {
    vi.setSystemTime(new Date('2026-12-03T03:00:00Z')) // still 2 December in New York
    const reply = await callTool(db(), 'create_habit', { title: 'Floss', timerMinutes: 30 })
    expect(saved('habits', reply.id)).toMatchObject({ user_id: ME, title: 'Floss', weekdays: [0, 1, 2, 3, 4, 5, 6], week_interval: 1, monthly: false, start_date: '2026-12-02', notify_time: null, timer_minutes: null, is_priority: false, current_streak: 0, best_streak: 0 })
  })

  it('create_routine with no weekdays runs any time (no reminder), with a habit step named in any case', async () => {
    const reply = await callTool(db(), 'create_routine', { title: 'Wind down', reminderTime: '21:00', steps: [{ title: 'Phone away' }, { habit: 'BRUSH TEETH' }] })
    expect(saved('routines', reply.id)).toMatchObject({ user_id: ME, title: 'Wind down', weekdays: null, notify_time: null, start_date: '2026-12-02' })
    const steps = tables.routine_steps!.filter((s) => s.routine_id === reply.id)
    expect(steps).toEqual([
      expect.objectContaining({ position: 0, title: 'Phone away', habit_id: null }),
      expect.objectContaining({ position: 1, title: 'Brush teeth', habit_id: 'h-teeth' }),
    ])
  })

  it('create_routine refuses a habit step for a habit I don\'t have, saving nothing', async () => {
    const reply = await callToolRaw(db(), 'create_routine', { title: 'Wind down', steps: [{ habit: 'Meditate' }] })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.noHabit('Meditate') })
    expect(tables.routines).toHaveLength(1)
  })

  it('add_routine_step puts the step after the last current step (removed steps ignored)', async () => {
    const reply = await callTool(db(), 'add_routine_step', { routine: 'evening ROUTINE', step: { title: 'Floss' } })
    expect(saved('routine_steps', reply.id)).toMatchObject({ routine_id: 'r-evening', position: 5, title: 'Floss', habit_id: null, start_date: '2026-12-02' })
  })

  it("add_routine_step refuses a routine I don't have", async () => {
    const reply = await callToolRaw(db(), 'add_routine_step', { routine: 'Morning', step: { title: 'Floss' } })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.noRoutine('Morning') })
  })

  it('add_vault_item saves into the bucket of that name in any case, making no new bucket', async () => {
    const reply = await callTool(db(), 'add_vault_item', { bucket: 'shopping LIST', title: 'Milk', link: LINK })
    expect(saved('vault_items', reply.id)).toMatchObject({ bucket_id: 'b-shop', title: 'Milk', link: LINK, checked: false, important: false, rating: null })
    expect(tables.vault_buckets).toHaveLength(2)
  })

  it("add_vault_item makes a bucket I don't have yet, after the others", async () => {
    const reply = await callTool(db(), 'add_vault_item', { bucket: 'Books to read', title: 'Piranesi' })
    const bucket = tables.vault_buckets!.find((b) => b.name === 'Books to read')
    expect(bucket).toMatchObject({ user_id: ME, position: 4 })
    expect(saved('vault_items', reply.id)).toMatchObject({ bucket_id: bucket!.id })
  })

  it('add_quest starts as Ugh and 30 min unless told otherwise', async () => {
    const reply = await callTool(db(), 'add_quest', { title: 'Build a birdhouse' })
    expect(saved('quests', reply.id)).toMatchObject({ title: 'Build a birdhouse', energy_level: 'ugh', time_bucket: '30m', status: 'open', times_picked: 0 })
  })

  it('add_quest makes #words in the title and details tags on the quest', async () => {
    const reply = await callTool(db(), 'add_quest', { title: 'Build a birdhouse #garden', details: 'Scrap #wood' })
    expect(saved('quests', reply.id)).toMatchObject({ title: 'Build a birdhouse', details: 'Scrap #wood' })
    expect(tables.item_tags).toEqual(['garden', 'wood'].map((name) => expect.objectContaining({ tag_id: tagIdFor(ME, name), item_type: 'quest', item_id: reply.id })))
  })

  it('add_post_it goes in front of the other Post Its, yellow unless told otherwise', async () => {
    const reply = await callTool(db(), 'add_post_it', { text: LONG })
    expect(saved('post_its', reply.id)).toMatchObject({ color: 'yellow', position: -1, body: `<p>${LONG}</p>` })
  })
})

describe('SPEC §10 Assistant connector: rules (call limits and the action log)', () => {
  const tables = (): Tables => ({
    profiles: [row({ id: 'p', timezone: 'America/New_York' })],
    tasks: [row({ id: 't1', title: 'Call the dentist', due_date: '2026-12-02', status: 'open', priority: 1, source: 'manual' })],
    tags: [],
    item_tags: [],
  })
  const MAY_WRITE = [{ can_write: true, can_delete: false, ended: false }]

  it.each([
    ['a reading tool', 'list_tasks', {}],
    ['a changing tool', 'complete_task', { task: 't1' }],
  ])('past the call limit, %s is refused and changes nothing', async (_, name, args) => {
    const t = tables()
    const before = JSON.stringify(t)
    const reply = await callToolRaw(fakeDb(t, MAY_WRITE, { limitReached: true }), name, args)
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.limit })
    expect(JSON.stringify(t)).toBe(before)
  })

  it('every change is recorded with the tool and a one-line summary; reading and a refused change are not', async () => {
    const t = tables()
    const db = fakeDb(t, MAY_WRITE)
    await callTool(db, 'list_tasks')
    await callTool(db, 'create_task', { title: 'Buy stamps #errands' })
    await callTool(db, 'complete_task', { task: 'Call the dentist' })
    await callToolRaw(db, 'delete_item', { kind: 'task', id: 't1' })
    expect(t.assistant_actions).toEqual([
      { tool: 'create_task', summary: messages.assistantLog.added('task', 'Buy stamps') },
      { tool: 'complete_task', summary: messages.assistantLog.completed('Call the dentist') },
    ])
  })
})

describe('SPEC §10 Assistant connector: updating tools', () => {
  // Ids are uuids, as the connector expects.
  const ID = {
    doneTask: '00000000-0000-4000-8000-0000000000a0',
    task: '00000000-0000-4000-8000-0000000000a1',
    teeth: '00000000-0000-4000-8000-0000000000b1',
    weekend: '00000000-0000-4000-8000-0000000000b2',
    habitStep: '00000000-0000-4000-8000-0000000000c1',
    wordsStep: '00000000-0000-4000-8000-0000000000c2',
    milk: '00000000-0000-4000-8000-0000000000d1',
    quest: '00000000-0000-4000-8000-0000000000e1',
    orphan: '00000000-0000-4000-8000-0000000000f1',
  }
  const MAY_WRITE = [{ can_write: true, can_delete: false, ended: false }]
  const MAY_DELETE = [{ can_write: true, can_delete: true, ended: false }]
  const LONG = 'Ask the landlord about the leaking tap in the upstairs bathroom before the end of the month, and check whether the boiler service is still booked for next week because the reminder email never arrived and I am not sure it went through properly at all, which would be annoying again.'
  let tables: Tables
  const db = (grant = MAY_WRITE) => fakeDb(tables, grant)
  const saved = (table: string, id: string) => tables[table]!.find((r) => r.id === id)

  beforeEach(() => {
    tables = {
      profiles: [row({ id: 'p', timezone: 'America/New_York' })],
      tasks: [
        row({ id: ID.doneTask, title: 'Call the dentist', due_date: '2026-11-30', status: 'done', completed_at: '2026-11-30T12:00:00Z', priority: 1, source: 'manual' }),
        row({ id: ID.task, title: 'Call the dentist', due_date: '2026-12-02', status: 'open', priority: 1, source: 'manual' }),
      ],
      tags: [],
      item_tags: [],
      // Every day since Sunday: Sunday and Monday kept, so today makes 3 in a row.
      habits: [
        row({ id: ID.teeth, title: 'Brush teeth', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-29', week_interval: 1, current_streak: 0, best_streak: 0 }),
        row({ id: ID.weekend, title: 'Long run', weekdays: [0, 6], start_date: '2026-11-01', week_interval: 1 }),
      ],
      habit_logs: [
        row({ id: logIdFor(ID.teeth, '2026-11-30'), habit_id: ID.teeth, date: '2026-11-30', status: 'completed' }),
        row({ id: logIdFor(ID.teeth, '2026-12-01'), habit_id: ID.teeth, date: '2026-12-01', status: 'completed' }),
      ],
      habit_pauses: [],
      routine_steps: [
        row({ id: ID.habitStep, routine_id: 'r1', position: 0, title: 'Brush teeth', habit_id: ID.teeth, start_date: '2026-11-01' }),
        row({ id: ID.wordsStep, routine_id: 'r1', position: 1, title: 'Wash face', habit_id: null, start_date: '2026-11-01' }),
      ],
      vault_items: [row({ id: ID.milk, bucket_id: 'b-shop', title: 'Milk', checked: false, rating: 4, link: 'https://example.com/milk' })],
      quests: [row({ id: ID.quest, title: 'Paint the fence', energy_level: 'ugh', time_bucket: '2h', status: 'open' })],
      inbox: [row({ id: ID.orphan, body: 'Dentist plan' })],
      activity_log: [],
    }
  })

  it('complete_task crosses off the open task of that title, not a done one with the same name', async () => {
    await callTool(db(), 'complete_task', { task: 'call the DENTIST' })
    expect(saved('tasks', ID.task)).toMatchObject({ status: 'done', completed_at: NOW.toISOString() })
    expect(saved('tasks', ID.doneTask)).toMatchObject({ completed_at: '2026-11-30T12:00:00Z' })
  })

  it('check_in_habit counts like a tap in the app: today is logged as kept and the streak goes up', async () => {
    const reply = await callTool(db(), 'check_in_habit', { habit: 'Brush teeth' })
    expect(saved('habit_logs', logIdFor(ID.teeth, '2026-12-02'))).toMatchObject({ habit_id: ID.teeth, date: '2026-12-02', status: 'completed', deleted_at: null })
    expect(saved('habits', ID.teeth)).toMatchObject({ current_streak: 3, best_streak: 3 })
    expect(reply).toMatchObject({ streak: 3 })
  })

  it("check_in_habit refuses a habit that isn't due today, logging nothing", async () => {
    const reply = await callToolRaw(db(), 'check_in_habit', { habit: 'Long run' })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.notDue('Long run') })
    expect(tables.habit_logs).toHaveLength(2)
  })

  it('update_item changes only the fields given', async () => {
    await callTool(db(), 'update_item', { kind: 'vault_item', id: ID.milk, checked: true })
    expect(saved('vault_items', ID.milk)).toMatchObject({ title: 'Milk', checked: true, rating: 4, link: 'https://example.com/milk' })
  })

  // Longer than the 300 characters a list shows, with every kind of formatting the editor makes.
  const FORMATTED = `<h2>Plan</h2><p><strong>Bold</strong> and <a href="https://example.com/">a link</a></p><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Done</p></div></li></ul><blockquote><p>${LONG}</p></blockquote><p>${LONG}</p>`

  it.each([
    ['task', 'tasks', ID.task, 'notes'],
    ['habit', 'habits', ID.teeth, 'notes'],
    ['vault_item', 'vault_items', ID.milk, 'notes'],
    ['quest', 'quests', ID.quest, 'details'],
  ])('get_item gives the whole notes of a %s, and sending them back with a line added keeps all the formatting', async (kind, table, id, column) => {
    Object.assign(saved(table, id)!, { [column]: FORMATTED })
    const { notes } = await callTool(db(), 'get_item', { kind, id })
    await callTool(db(), 'update_item', { kind, id, notes: `${notes}<p>One more</p>` })
    expect(saved(table, id)).toMatchObject({ [column]: `${FORMATTED}<p>One more</p>` })
  })

  it('get_item works for an assistant that may only see, and refuses an id that is not mine', async () => {
    const seeOnly = db([{ can_write: false, can_delete: false, ended: false }])
    expect(await callTool(seeOnly, 'get_item', { kind: 'orphan', id: ID.orphan })).toEqual({ kind: 'orphan', id: ID.orphan, title: 'Dentist plan' })
    expect(await callToolRaw(seeOnly, 'get_item', { kind: 'task', id: 'someone-elses' })).toEqual({ isError: true, text: messages.assistantTools.noItem('task') })
  })

  it('update_item fits a long new title like Capture (the rest into the notes) and makes #words tags', async () => {
    await callTool(db(), 'update_item', { kind: 'task', id: ID.task, title: `Dentist #health\n${LONG}` })
    expect(saved('tasks', ID.task)).toMatchObject({ title: 'Dentist', notes: LONG })
    expect(tables.item_tags).toEqual([expect.objectContaining({ item_id: ID.task, tag_id: tagIdFor(ME, 'health') })])
  })

  it('update_item makes #words in a quest’s new title tags on it', async () => {
    await callTool(db(), 'update_item', { kind: 'quest', id: ID.quest, title: 'Paint the fence #garden' })
    expect(saved('quests', ID.quest)).toMatchObject({ title: 'Paint the fence' })
    expect(tables.item_tags).toEqual([expect.objectContaining({ item_type: 'quest', item_id: ID.quest, tag_id: tagIdFor(ME, 'garden') })])
  })

  it.each([
    ['a field the kind does not have', { kind: 'quest', id: ID.quest, priority: 'high' }, messages.assistantTools.notFor('priority', 'quest')],
    ['a reminder time already gone today', { kind: 'task', id: ID.task, priority: 'high', reminderTime: '09:00' }, messages.assistantTools.reminderPast],
    ['a step that is a habit', { kind: 'routine_step', id: ID.habitStep, title: 'Floss' }, messages.assistantTools.stepIsHabit],
    ['an id that is not mine', { kind: 'task', id: 'someone-elses' }, messages.assistantTools.noItem('task')],
  ])('update_item refuses %s, saving nothing', async (_, args, text) => {
    const before = JSON.stringify(tables)
    expect(await callToolRaw(db(), 'update_item', { title: 'New title', ...args })).toEqual({ isError: true, text })
    expect(JSON.stringify(tables)).toBe(before)
  })

  it('delete_item is marked destructive, so the assistant asks first', async () => {
    const res = await handleMcp(rpc('tools/list'), ENV, caller(db()))
    const { result } = (await res.json()) as { result: { tools: { name: string; annotations: Record<string, boolean> }[] } }
    expect(result.tools.find((t) => t.name === 'delete_item')?.annotations).toMatchObject({ destructiveHint: true })
  })

  it('delete_item is refused, deleting nothing, when Delete is off', async () => {
    const reply = await callToolRaw(db(MAY_WRITE), 'delete_item', { kind: 'quest', id: ID.quest })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.deleteOff })
    expect(saved('quests', ID.quest)).toMatchObject({ deleted_at: null })
  })

  it("delete_item deletes softly, and a habit's routine steps go with it", async () => {
    await callTool(db(MAY_DELETE), 'delete_item', { kind: 'habit', id: ID.teeth })
    // It keeps its best streak for trophies, as deleting it in the app does (SPEC §4 Keeping the database small).
    expect(saved('habits', ID.teeth)).toMatchObject({ deleted_at: NOW.toISOString(), best_streak: 2 })
    expect(saved('routine_steps', ID.habitStep)).toMatchObject({ deleted_at: NOW.toISOString() })
    expect(saved('routine_steps', ID.wordsStep)).toMatchObject({ deleted_at: null })
  })

  it('deleting a routine from Claude keeps its best streak, as in the app (SPEC §4 Keeping the database small)', async () => {
    const morning = '00000000-0000-4000-8000-0000000000c9'
    tables.routines = [row({ id: morning, title: 'Morning', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-30', week_interval: 1 })]
    tables.routine_runs = ['2026-11-30', '2026-12-01'].map((d) => row({ id: `run-${d}`, routine_id: morning, date: d, started_at: `${d}T12:00:00Z`, finished_at: `${d}T12:10:00Z` }))
    await callTool(db(MAY_DELETE), 'delete_item', { kind: 'routine', id: morning })
    expect(saved('routines', morning)).toMatchObject({ deleted_at: NOW.toISOString(), best_streak: 2 })
  })

  it('deleting the last Orphan counts toward the Orphans trophy, as in the app', async () => {
    await callTool(db(MAY_DELETE), 'delete_item', { kind: 'orphan', id: ID.orphan })
    expect(tables.activity_log).toEqual([expect.objectContaining({ kind: 'orphans_cleared', user_id: ME })])
  })
})

describe('SPEC §10 Assistant connector: sub-tasks and routine editing', () => {
  const MAY_WRITE = [{ can_write: true, can_delete: false, ended: false }]
  const ID = {
    project: '00000000-0000-4000-8000-0000000001a1',
    s1: '00000000-0000-4000-8000-0000000001b1',
    s2: '00000000-0000-4000-8000-0000000001b2',
    s3: '00000000-0000-4000-8000-0000000001b3',
    plain: '00000000-0000-4000-8000-0000000001a2',
    routine: '00000000-0000-4000-8000-0000000001c1',
    r1: '00000000-0000-4000-8000-0000000001d1',
    r2: '00000000-0000-4000-8000-0000000001d2',
    r3: '00000000-0000-4000-8000-0000000001d3',
    teeth: '00000000-0000-4000-8000-0000000001e1',
  }
  let tables: Tables
  const saved = (table: string, id: string) => tables[table]!.find((r) => r.id === id)
  const step = (id: string, title: string, order: number, extra: Record<string, unknown> = {}) =>
    row({ id, title, parent_id: ID.project, sort_order: order, status: 'open', priority: 3, source: 'manual', ...extra })

  beforeEach(() => {
    tables = {
      profiles: [row({ id: 'p', timezone: 'America/New_York' })],
      tasks: [
        row({ id: ID.project, title: 'Paint the room', due_date: '2026-12-05', status: 'open', priority: 3, source: 'manual' }),
        step(ID.s1, 'Buy paint', 0),
        step(ID.s2, 'Tape edges', 1),
        step(ID.s3, 'Roll walls', 2),
        row({ id: ID.plain, title: 'Call the dentist', status: 'open', priority: 1, source: 'manual' }),
      ],
      tags: [],
      item_tags: [],
      habits: [row({ id: ID.teeth, title: 'Brush teeth', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', week_interval: 1 })],
      routines: [row({ id: ID.routine, title: 'Evening', weekdays: [1, 3], week_interval: 1, notify_time: '20:00:00', start_date: '2026-11-01' })],
      routine_steps: [
        row({ id: ID.r1, routine_id: ID.routine, position: 0, title: 'Wash face', habit_id: null, start_date: '2026-11-01' }),
        row({ id: ID.r2, routine_id: ID.routine, position: 1, title: 'Floss', habit_id: null, start_date: '2026-11-01' }),
        row({ id: ID.r3, routine_id: ID.routine, position: 2, title: 'Read', habit_id: null, start_date: '2026-11-01' }),
      ],
      activity_log: [],
    }
  })
  const db = () => fakeDb(tables, MAY_WRITE)
  const order = (table: string, parent: string, col: string) => tables[table]!.filter((r) => r[col] === parent).sort((x, y) => Number(x.position ?? x.sort_order) - Number(y.position ?? y.sort_order)).map((r) => r.title)

  it('create_task takes steps and makes them sub-tasks of it, in order, with their own notes and day', async () => {
    const reply = await callTool(db(), 'create_task', { title: 'Plan the trip', priority: 'high', steps: [{ title: 'Book flights', date: '2026-12-10' }, { title: 'Pack', notes: 'Passport!' }] })
    const kids = tables.tasks!.filter((t) => t.parent_id === reply.id)
    expect(kids.map((t) => [t.title, t.sort_order, t.due_date, t.notes, t.priority, t.status])).toEqual([['Book flights', 0, '2026-12-10', null, 3, 'open'], ['Pack', 1, null, 'Passport!', 3, 'open']])
    expect(reply.steps).toHaveLength(2)
  })

  it('create_task with more than 20 steps is refused, saving nothing', async () => {
    const before = JSON.stringify(tables)
    const steps = Array.from({ length: 21 }, (_, i) => ({ title: `Step ${i}` }))
    const reply = await callToolRaw(db(), 'create_task', { title: 'Big', steps })
    expect(reply.isError).toBe(true)
    expect(JSON.stringify(tables)).toBe(before)
  })

  it('add_steps adds to the end of an existing task named by title', async () => {
    await callTool(db(), 'add_steps', { task: 'paint the room', steps: [{ title: 'Clean brushes' }] })
    expect(order('tasks', ID.project, 'parent_id')).toEqual(['Buy paint', 'Tape edges', 'Roll walls', 'Clean brushes'])
  })

  it('add_steps refuses a 21st step (done ones count) and a step as the parent, saving nothing', async () => {
    for (let i = 3; i < 20; i++) tables.tasks!.push(step(`00000000-0000-4000-8000-00000000f0${String(i).padStart(2, '0')}`, `More ${i}`, i, { status: 'done' }))
    const before = JSON.stringify(tables)
    expect(await callToolRaw(db(), 'add_steps', { task: 'Paint the room', steps: [{ title: 'One too many' }] })).toEqual({ isError: true, text: messages.assistantTools.stepsFull })
    expect(await callToolRaw(db(), 'add_steps', { task: ID.s1, steps: [{ title: 'Nested' }] })).toEqual({ isError: true, text: messages.assistantTools.parentIsStep })
    expect(JSON.stringify(tables)).toBe(before)
  })

  it("a sub-task rule the database refuses (the 20 limit's code is the call limit's too) is told as the rule", async () => {
    const real = db()
    const refusing: ConnectorDb = { ...real, save: async (table, rows) => { if (rows.some((r) => 'parent_id' in r && r.parent_id)) throw new DbError('tasks: A task can have at most 20 sub-tasks', 'P0429'); return real.save(table, rows) } }
    const reply = await callToolRaw(refusing, 'add_steps', { task: 'Paint the room', steps: [{ title: 'Race' }] })
    expect(reply).toEqual({ isError: true, text: messages.assistantTools.stepsFull })
  })

  it('delete_item on a Parent Task deletes its steps too, done ones included, as the app does', async () => {
    tables.tasks!.push(step('00000000-0000-4000-8000-0000000001b4', 'Old step', 3, { status: 'done' }))
    await callTool(fakeDb(tables, [{ can_write: true, can_delete: true, ended: false }]), 'delete_item', { kind: 'task', id: ID.project })
    expect(tables.tasks!.filter((t) => t.id === ID.project || t.parent_id === ID.project).map((t) => !!t.deleted_at)).toEqual([true, true, true, true, true])
    expect(saved('tasks', ID.plain)).toMatchObject({ deleted_at: null })
  })

  it('complete_task works on a step alone, and on a Parent Task it takes its open steps too', async () => {
    await callTool(db(), 'complete_task', { task: ID.s1 })
    expect(saved('tasks', ID.s1)).toMatchObject({ status: 'done', completed_with_parent: false })
    expect(saved('tasks', ID.project)).toMatchObject({ status: 'open' })
    await callTool(db(), 'complete_task', { task: 'Paint the room' })
    expect(saved('tasks', ID.project)).toMatchObject({ status: 'done' })
    expect(saved('tasks', ID.s2)).toMatchObject({ status: 'done', completed_with_parent: true })
    expect(saved('tasks', ID.s1)).toMatchObject({ completed_with_parent: false })
  })

  it('update_item on a step sets title, notes, day, reminder time and Include in Quests, keeping the one-level shape', async () => {
    await callTool(db(), 'update_item', { kind: 'task', id: ID.s2, title: 'Tape #edges', notes: 'Blue tape', date: '2026-12-04', reminderTime: '21:00', includeInQuests: true })
    expect(saved('tasks', ID.s2)).toMatchObject({ title: 'Tape #edges', notes: 'Blue tape', due_date: '2026-12-04', reminder_time: '21:00', include_in_quests: true, parent_id: ID.project })
    expect(tables.tags).toEqual([])
  })

  it('update_item moves a step by position among the open ones; a step has no priority and a plain task no position', async () => {
    await callTool(db(), 'update_item', { kind: 'task', id: ID.s3, position: 1 })
    expect(order('tasks', ID.project, 'parent_id')).toEqual(['Roll walls', 'Buy paint', 'Tape edges'])
    expect(await callToolRaw(db(), 'update_item', { kind: 'task', id: ID.s1, priority: 'low' })).toEqual({ isError: true, text: messages.assistantTools.priorityOfStep })
    expect(await callToolRaw(db(), 'update_item', { kind: 'task', id: ID.plain, position: 1 })).toEqual({ isError: true, text: messages.assistantTools.positionOfStep })
  })

  it('update_item on a Parent Task’s priority carries it to its steps, which lose their reminders when it is no longer High', async () => {
    tables.tasks!.find((t) => t.id === ID.s1)!.reminder_time = '09:00'
    await callTool(db(), 'update_item', { kind: 'task', id: ID.project, priority: 'low' })
    expect(saved('tasks', ID.s1)).toMatchObject({ priority: 1, reminder_time: null })
    expect(saved('tasks', ID.s2)).toMatchObject({ priority: 1 })
  })

  it('update_item on a task sets Include in Quests', async () => {
    await callTool(db(), 'update_item', { kind: 'task', id: ID.plain, includeInQuests: true })
    expect(saved('tasks', ID.plain)).toMatchObject({ include_in_quests: true })
  })

  it('update_item sets and clears a task’s deadline, separate from its date; a step has none (SPEC §5 Tasks, Due by)', async () => {
    const date = saved('tasks', ID.plain)!.due_date
    await callTool(db(), 'update_item', { kind: 'task', id: ID.plain, dueBy: '2026-12-20', remindDaysBefore: 7 })
    expect(saved('tasks', ID.plain)).toMatchObject({ due_date: date, due_by: '2026-12-20', due_by_warn_days: 7 })
    await callTool(db(), 'update_item', { kind: 'task', id: ID.plain, dueBy: null })
    expect(saved('tasks', ID.plain)).toMatchObject({ due_date: date, due_by: null, due_by_warn_days: null })
    expect((await callToolRaw(db(), 'update_item', { kind: 'task', id: ID.s1, dueBy: '2026-12-20' })).isError).toBe(true)
    // An early reminder with no deadline would be lost, so it's refused rather than called done.
    expect((await callToolRaw(db(), 'update_item', { kind: 'task', id: ID.plain, remindDaysBefore: 7 })).isError).toBe(true)
    expect((await callToolRaw(db(), 'create_task', { title: 'Taxes', remindDaysBefore: 7 })).isError).toBe(true)
  })

  it('update_item blocks a task with why and unblocks it; list_tasks keeps it only in the blocked list (SPEC §5 Tasks, Blocked)', async () => {
    const listed = async (list: string) => ((await callTool(db(), 'list_tasks', { list })) as { tasks: { id: string }[] }).tasks
    await callTool(db(), 'update_item', { kind: 'task', id: ID.project, blocked: true, blockedReason: 'the landlord' })
    expect(await listed('blocked')).toMatchObject([{ id: ID.project, blockedReason: 'the landlord' }])
    expect((await listed('upcoming')).map((t) => t.id)).not.toContain(ID.project)
    await callTool(db(), 'update_item', { kind: 'task', id: ID.project, blocked: false, priority: 'low' })
    expect(saved('tasks', ID.project)).toMatchObject({ blocked_at: null, blocked_reason: null, priority: 1 })
    // A reason for a task that isn't blocked would be lost, so it's refused rather than called done.
    expect(await callToolRaw(db(), 'update_item', { kind: 'task', id: ID.project, blockedReason: 'x' })).toEqual({ isError: true, text: messages.assistantTools.needsBlocked })
  })

  it('update_item on a routine changes its schedule and reminder; running any time drops the reminder', async () => {
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, weekdays: [5, 2], everyTwoWeeks: true, reminderTime: '19:30' })
    expect(saved('routines', ID.routine)).toMatchObject({ weekdays: [2, 5], week_interval: 2, notify_time: '19:30' })
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, weekdays: null })
    expect(saved('routines', ID.routine)).toMatchObject({ weekdays: null, week_interval: 1, notify_time: null })
    expect(await callToolRaw(db(), 'update_item', { kind: 'routine', id: ID.routine, reminderTime: '19:30' })).toEqual({ isError: true, text: messages.assistantTools.noReminderAnytime })
  })

  it('update_item makes a routine repeat every month on its start date’s day, and every 2 weeks switches it off again', async () => {
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, monthly: true, startDate: '2026-12-15' })
    expect(saved('routines', ID.routine)).toMatchObject({ monthly: true, start_date: '2026-12-15', week_interval: 1 })
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, everyTwoWeeks: true })
    expect(saved('routines', ID.routine)).toMatchObject({ monthly: false, week_interval: 2 })
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, monthly: true })
    await callTool(db(), 'update_item', { kind: 'routine', id: ID.routine, weekdays: null })
    expect(saved('routines', ID.routine)).toMatchObject({ weekdays: null, monthly: false })
  })

  it('update_item on a routine step reorders it and links or unlinks a habit', async () => {
    await callTool(db(), 'update_item', { kind: 'routine_step', id: ID.r3, position: 1 })
    expect(order('routine_steps', ID.routine, 'routine_id')).toEqual(['Read', 'Wash face', 'Floss'])
    await callTool(db(), 'update_item', { kind: 'routine_step', id: ID.r2, habit: 'brush TEETH' })
    expect(saved('routine_steps', ID.r2)).toMatchObject({ habit_id: ID.teeth, title: 'Brush teeth' })
    await callTool(db(), 'update_item', { kind: 'routine_step', id: ID.r2, habit: null })
    expect(saved('routine_steps', ID.r2)).toMatchObject({ habit_id: null, title: 'Brush teeth' })
  })

  it('add_routine_step takes a position, moving the later steps down', async () => {
    await callTool(db(), 'add_routine_step', { routine: 'Evening', step: { habit: 'Brush teeth' }, position: 2 })
    expect(order('routine_steps', ID.routine, 'routine_id')).toEqual(['Wash face', 'Brush teeth', 'Floss', 'Read'])
  })

  it('list_tasks shows a Parent Task with its sub-tasks under it, not twice', async () => {
    tables.tasks![1]!.due_date = '2026-12-02'
    const { tasks } = await callTool(db(), 'list_tasks', { list: 'upcoming' })
    const project = tasks.find((t: { id: string }) => t.id === ID.project)
    expect(project).toMatchObject({ stepsDone: '0 of 3' })
    expect(project.steps.map((s: { title: string }) => s.title)).toEqual(['Buy paint', 'Tape edges', 'Roll walls'])
    expect(tasks.filter((t: { title: string }) => t.title === 'Tape edges')).toHaveLength(0)
  })
})
