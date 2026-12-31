// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { supabaseRemote } from '@/sync/supabaseRemote'
import type { ReminderStateRow, Remote } from '@/sync/types'
import { answerRest } from '../../support/memoryRest'
import { MemoryServer } from '../../support/memoryServer'
import { taskRow } from '../../support/rows'

// The real Supabase client; only its network is replaced, by the in-memory server.
let server: MemoryServer
let remote: Remote
let requests: { method: string; url: string; body: unknown }[]
/** Runs after each answer, as something happening on the server between two requests. */
let afterAnswer: () => void

beforeEach(() => {
  server = new MemoryServer('me')
  requests = []
  afterAnswer = () => {}
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    const text = await req.text()
    const body: unknown = text ? JSON.parse(text) : undefined
    requests.push({ method: req.method, url: req.url, body })
    const { status, json } = answerRest(server, { method: req.method, url: req.url, headers: Object.fromEntries(req.headers), body })
    afterAnswer()
    return new Response(json === undefined ? null : JSON.stringify(json), { status })
  }
  remote = supabaseRemote(createClient('http://localhost:54321', 'key', { global: { fetch }, auth: { persistSession: false, autoRefreshToken: false } }))
})

const id = (n: number) => `t${String(n).padStart(5, '0')}`
const at = (second: number) => new Date(Date.UTC(2026, 9, 1, 0, 0, second)).toISOString()

describe('SPEC §7 Sync: a download gets every row, however many there are', () => {
  it('more than one page of rows saved at the same moment all arrive once', async () => {
    // Put in newest id first, so rows with the same time are only in order if the download asks for that.
    server.seed('tasks', Array.from({ length: 2500 }, (_, i) => ({ ...taskRow({ id: id(2499 - i), title: 'x' }), updated_at: at(1) })))
    const rows = await remote.pullSince('tasks', null)
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 2500 }, (_, i) => id(i)))
  })

  it('a row edited between two pages arrives as edited, and no other row is missed', async () => {
    server.seed('tasks', Array.from({ length: 1500 }, (_, i) => ({ ...taskRow({ id: id(i), title: 'before' }), updated_at: at(i) })))
    afterAnswer = () => {
      afterAnswer = () => {}
      server.save('tasks', [{ ...taskRow({ id: id(0), title: 'edited' }) }])
    }
    const rows = await remote.pullSince('tasks', null)
    expect(new Set(rows.map((r) => r.id)).size).toBe(1500)
    expect(rows.at(-1)).toMatchObject({ id: id(0), title: 'edited' })
  })

  it('asks only for what changed since last time, that moment included', async () => {
    server.seed('tasks', [1, 2, 3].map((n) => ({ ...taskRow({ id: id(n), title: 'x' }), updated_at: at(n) })))
    expect((await remote.pullSince('tasks', at(2))).map((r) => r.id)).toEqual([id(2), id(3)])
  })
})

describe('SPEC §4: fields the server owns never come from the device', () => {
  const reminder: ReminderStateRow = { id: 'r1', kind: 'habit', item_id: 'h1', date: '2026-11-10', deleted_at: null }

  it.each([
    ['one row', async (row: ReminderStateRow) => [await remote.upsert('reminder_state', row)]],
    ['several rows', (row: ReminderStateRow) => remote.upsertMany('reminder_state', [row, { ...row, id: 'r2' }])],
  ])('uploading %s sends no timestamps and leaves when a reminder was last sent alone', async (_, upload) => {
    server.seed('reminder_state', [{ ...reminder, last_sent_at: '2026-11-10T14:00:00Z' }])
    const stale = { ...reminder, snoozed_until: '2026-11-10T15:00:00Z', last_sent_at: null, created_at: at(1), updated_at: at(1) }
    const stored = await upload(stale)
    expect(stored[0]).toMatchObject({ snoozed_until: '2026-11-10T15:00:00Z', last_sent_at: '2026-11-10T14:00:00Z' })
    expect(JSON.stringify(requests)).not.toMatch(/created_at|updated_at|last_sent_at/)
  })
})

describe('SPEC §7 Sync: a refused upload', () => {
  it('is an error with the server’s reason, and none of its rows are saved', async () => {
    server.refuse.add('t2')
    await expect(remote.upsertMany('tasks', [taskRow({ id: 't1', title: 'a' }), taskRow({ id: 't2', title: 'b' })])).rejects.toThrow('refused t2')
    expect(server.tables.tasks!.size).toBe(0)
  })
})
