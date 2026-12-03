import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleMcp, permissionsOf, type Caller } from '@/assistant/connector/http'
import type { ConnectorDb } from '@/assistant/connector/db'

// SPEC §10 Assistant connector: the /mcp endpoint, run through the real MCP transport with a fake database.
const ENV = { supabaseUrl: 'https://project.supabase.co', supabaseAnonKey: 'anon' }
const ME = 'user-1'
const NOW = new Date('2026-12-02T15:00:00Z') // 10:00 am in New York, Wednesday

type Tables = Record<string, Record<string, unknown>[]>

function fakeDb(tables: Tables, grant: Record<string, unknown>[] = []): ConnectorDb {
  return {
    async rows<T>(table: string, options: { since?: { column: string; value: string } } = {}) {
      const rows = (tables[table] ?? []).filter((r) => !r.deleted_at && (!options.since || String(r[options.since.column]) >= options.since.value))
      return rows as T[]
    },
    async call<T>(fn: string) {
      if (fn !== 'assistant_grant') throw new Error(`unexpected ${fn}`)
      return grant as T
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

async function callTool(db: ConnectorDb, name: string, args: Record<string, unknown> = {}) {
  const res = await handleMcp(rpc('tools/call', { name, arguments: args }), ENV, caller(db))
  const body = (await res.json()) as { result: { content: { text: string }[] } }
  return JSON.parse(body.result.content[0]!.text)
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
