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

  it('update_item fits a long new title like Capture (the rest into the notes) and makes #words tags', async () => {
    await callTool(db(), 'update_item', { kind: 'task', id: ID.task, title: `Dentist #health\n${LONG}` })
    expect(saved('tasks', ID.task)).toMatchObject({ title: 'Dentist', notes: LONG })
    expect(tables.item_tags).toEqual([expect.objectContaining({ item_id: ID.task, tag_id: tagIdFor(ME, 'health') })])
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
