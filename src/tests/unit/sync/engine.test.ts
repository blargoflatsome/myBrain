import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalDb } from '@/sync/db'
import { SyncEngine } from '@/sync/engine'
import { FakeRemote } from '../../support/fakeRemote'
import type { DailyQuestRow, HabitLogRow, LifetimeTallyRow, NotificationRow, SyncStatus, TaskRow } from '@/sync/types'

let db: LocalDb
let remote: FakeRemote
let engine: SyncEngine
let statuses: SyncStatus[]

function task(id: string, title: string): TaskRow {
  return { id, title, due_date: null, status: 'open', source: 'capture', deleted_at: null }
}

beforeEach(() => {
  db = new LocalDb(`test-${crypto.randomUUID()}`)
  remote = new FakeRemote()
  statuses = []
  engine = new SyncEngine(db, remote, (s) => statuses.push(s), () => remote.online)
})

afterEach(async () => {
  await db.delete()
})

describe('Spec §2/§7: capturing works offline and syncs later', () => {
  it('saves to the device and queues the change when offline', async () => {
    remote.online = false
    await engine.save('tasks', task('t1', 'buy milk'))
    await engine.flush()

    expect(await db.tasks.get('t1')).toMatchObject({ title: 'buy milk' })
    expect(await db.outbox.count()).toBe(1)
    expect(remote.tables.tasks.size).toBe(0)
    expect(engine.getStatus()).toEqual({ state: 'offline', pending: 1 })
  })

  it('uploads queued changes once back online', async () => {
    remote.online = false
    await engine.save('tasks', task('t1', 'buy milk'))
    await engine.flush()

    remote.online = true
    await engine.sync()

    expect(remote.tables.tasks.get('t1')).toMatchObject({ title: 'buy milk' })
    expect(await db.outbox.count()).toBe(0)
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 })
  })

  it('uploads queued changes in the order they were made', async () => {
    remote.online = false
    await engine.save('vault_buckets', { id: 'b1', name: 'Books', position: 3, deleted_at: null })
    await engine.save('vault_items', { id: 'i1', bucket_id: 'b1', title: 'Dune', deleted_at: null })
    remote.online = true

    const order: string[] = []
    const upsert = remote.upsert.bind(remote)
    remote.upsert = (async (table, row) => {
      order.push(table)
      return upsert(table, row)
    }) as typeof remote.upsert
    await engine.flush()

    expect(order).toEqual(['vault_buckets', 'vault_items'])
  })

  it('a row saved several times while offline uploads once, as its latest copy', async () => {
    remote.online = false
    for (const title of ['buy', 'buy mi', 'buy milk']) await engine.save('tasks', task('t1', title))
    remote.online = true
    await engine.flush()

    expect(remote.tables.tasks.get('t1')).toMatchObject({ title: 'buy milk' })
    expect(remote.upserts).toBe(1)
    expect(await db.outbox.count()).toBe(0)
  })

  it('keeps the rest of the queue when the connection drops mid-upload', async () => {
    remote.online = false
    // Two tables, so two requests.
    await engine.save('tasks', task('t1', 'one'))
    await engine.save('inbox', { id: 'n1', body: 'two', deleted_at: null })
    remote.online = true
    let calls = 0
    const upsert = remote.upsert.bind(remote)
    remote.upsert = (async (table, row) => {
      calls += 1
      if (calls === 2) remote.online = false
      return upsert(table, row)
    }) as typeof remote.upsert
    await engine.flush()

    expect(remote.tables.tasks.has('t1')).toBe(true)
    expect(remote.tables.inbox.has('n1')).toBe(false)
    expect(await db.outbox.count()).toBe(1)
  })

  it('many changes to one table upload in one request; a refused one leaves the rest uploaded and only it marked', async () => {
    remote.online = false
    for (let i = 0; i < 10; i++) await engine.save('tasks', task(`t${i}`, `task ${i}`))
    remote.online = true
    await engine.flush()
    expect(remote.batches).toBe(1)
    expect(remote.tables.tasks.size).toBe(10)
    expect(await db.tasks.get('t3')).toMatchObject({ updated_at: remote.tables.tasks.get('t3')?.updated_at })
    expect(await db.outbox.count()).toBe(0)

    remote.online = false
    for (let i = 0; i < 5; i++) await engine.save('tasks', task(`t${i}`, `edited ${i}`))
    remote.refuse.add('t2')
    remote.online = true
    await engine.flush()
    expect([...remote.tables.tasks.values()].filter((t) => t.title.startsWith('edited')).map((t) => t.id)).toEqual(['t0', 't1', 't3', 't4'])
    expect((await db.outbox.toArray()).map((e) => [e.rowId, !!e.error])).toEqual([['t2', true]])
    expect(engine.getStatus().state).toBe('error')
  })
})

describe('Spec §7: anything a screen hands over can be saved', () => {
  it('saves rows that are Vue reactive objects with lists inside (e.g. habit weekdays)', async () => {
    const { reactive } = await import('vue')
    const habit = reactive({
      id: 'h1',
      title: 'Stretch',
      weekdays: [1, 2, 3],
      start_date: '2026-11-10',
      deleted_at: null,
    })
    await engine.save('habits', habit)
    expect(await db.habits.get('h1')).toMatchObject({ weekdays: [1, 2, 3] })
  })
})

describe('Spec §7: background updates never overwrite an edit', () => {
  it('patch changes only the given fields of the latest stored copy', async () => {
    await engine.save('habits', { id: 'h1', title: 'Stretch', weekdays: [1], start_date: '2026-11-10', is_priority: false, deleted_at: null })
    await engine.save('habits', { id: 'h1', title: 'Stretch', weekdays: [1], start_date: '2026-11-10', is_priority: true, deleted_at: null })
    await engine.patch('habits', 'h1', () => ({ current_streak: 4 }))
    expect(await db.habits.get('h1')).toMatchObject({ is_priority: true, current_streak: 4 })
  })

  it('patch saves nothing when there is nothing to change', async () => {
    await engine.save('habits', { id: 'h2', title: 'Read', weekdays: [1], start_date: '2026-11-10', deleted_at: null })
    await engine.flush()
    expect(await engine.patch('habits', 'h2', () => null)).toBe(false)
    expect(await db.outbox.count()).toBe(0)
  })

  it('a pull that started before my latest change uploaded never brings back the older copy', async () => {
    await engine.save('tasks', task('t9', 'first'))
    await engine.flush()
    const stale = await remote.pullSince('tasks', null)
    // The download is in flight while I change the task again and the change uploads.
    remote.pullSince = (async () => {
      await engine.save('tasks', task('t9', 'second'))
      await engine.flush()
      return stale
    }) as typeof remote.pullSince
    await engine.pull(['tasks'])
    expect(await db.tasks.get('t9')).toMatchObject({ title: 'second' })
  })
})

describe('Spec §7: retried uploads never create duplicates', () => {
  it('sending the same change twice leaves one row on the server', async () => {
    await engine.save('tasks', task('t1', 'first'))
    await engine.flush()
    await engine.save('tasks', { ...task('t1', 'edited'), status: 'open' })
    await engine.flush()

    expect(remote.tables.tasks.size).toBe(1)
    expect(remote.tables.tasks.get('t1')?.title).toBe('edited')
  })
})

describe('Spec §4/§7: updated_at is set by the server', () => {
  it('stores the server timestamps on the device after upload', async () => {
    await engine.save('tasks', task('t1', 'x'))
    await engine.flush()
    const local = await db.tasks.get('t1')
    expect(local?.updated_at).toBe(remote.tables.tasks.get('t1')?.updated_at)
    expect(local?.updated_at).toMatch(/^2026-11-06T12:00/)
  })
})

describe('Spec §7: deletions are soft deletes that sync to other devices', () => {
  it('removing a row sets deleted_at and uploads it instead of erasing it', async () => {
    await engine.save('tasks', task('t1', 'x'))
    await engine.flush()
    await engine.remove('tasks', 't1')
    await engine.flush()

    expect((await db.tasks.get('t1'))?.deleted_at).toBeTruthy()
    expect(remote.tables.tasks.get('t1')?.deleted_at).toBeTruthy()
  })

  it('removing several rows at once deletes each one and syncs every deletion', async () => {
    for (const id of ['t1', 't2', 't3']) await engine.save('tasks', task(id, id))
    await engine.flush()
    await engine.removeMany('tasks', ['t1', 't3', 'not-here'])
    await engine.flush()

    expect([...remote.tables.tasks.values()].map((t) => [t.id, !!t.deleted_at])).toEqual([['t1', true], ['t2', false], ['t3', true]])
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('Spec §7: changes from other devices arrive by pull and Realtime', () => {
  it('pulls rows another device created', async () => {
    remote.writeFromOtherDevice('quests', { id: 'q1', title: 'learn to juggle', status: 'open', deleted_at: null })
    await engine.pull()
    expect(await db.quests.get('q1')).toMatchObject({ title: 'learn to juggle' })
  })

  it('only asks for rows changed since the last pull', async () => {
    remote.writeFromOtherDevice('inbox', { id: 'n1', body: 'one', deleted_at: null })
    await engine.pull()
    const seen: (string | null)[] = []
    const pullSince = remote.pullSince.bind(remote)
    remote.pullSince = (async (table, since) => {
      if (table === 'inbox') seen.push(since)
      return pullSince(table, since)
    }) as typeof remote.pullSince
    await engine.pull()
    expect(seen[0]).toBe(remote.tables.inbox.get('n1')?.updated_at)
  })

  it('a pull that brings back the copy this device already has writes nothing, so screens are not redrawn', async () => {
    remote.writeFromOtherDevice('quests', { id: 'q1', title: 'learn to juggle', status: 'open', deleted_at: null })
    await engine.pull()
    let writes = 0
    db.quests.hook('creating', () => void writes++)
    db.quests.hook('updating', () => void writes++)
    await engine.pull()
    expect(writes).toBe(0)
    remote.writeFromOtherDevice('quests', { id: 'q1', title: 'learn to unicycle', status: 'open', deleted_at: null })
    await engine.pull()
    expect(await db.quests.get('q1')).toMatchObject({ title: 'learn to unicycle' })
  })

  it('does not overwrite a row that still has changes waiting to upload on this device', async () => {
    remote.writeFromOtherDevice('tasks', task('t1', 'from laptop'))
    remote.online = false
    await engine.save('tasks', task('t1', 'from phone, offline'))
    remote.online = true
    await engine.pull()
    expect((await db.tasks.get('t1'))?.title).toBe('from phone, offline')
  })

  it('a table counts as downloaded once its own rows are stored, without waiting for the rest of the sync', async () => {
    remote.writeFromOtherDevice('badges', { id: 'b1', kind: 'first_task', earned_at: '2026-11-05T15:00:00Z', deleted_at: null })
    // Another table is still downloading (it never finishes in this test).
    const pullSince = remote.pullSince.bind(remote)
    remote.pullSince = (async (table, since) => (table === 'tasks' ? new Promise(() => {}) : pullSince(table, since))) as typeof remote.pullSince
    const ready = new Promise<boolean>((resolve) => {
      engine = new SyncEngine(db, remote, () => {}, () => true, (table) => {
        if (table === 'badges') void db.badges.get('b1').then((b) => resolve(!!b))
      })
    })
    void engine.pull(['tasks', 'badges'])
    expect(await ready).toBe(true)
  })

  it('the last edit to reach the server wins', async () => {
    remote.writeFromOtherDevice('tasks', task('t1', 'from laptop'))
    remote.online = false
    await engine.save('tasks', task('t1', 'older phone edit'))
    remote.online = true
    await engine.sync()
    expect(remote.tables.tasks.get('t1')?.title).toBe('older phone edit')
    expect((await db.tasks.get('t1'))?.title).toBe('older phone edit')
  })
})

describe('Spec §7: small online/offline/syncing indicator', () => {
  it('reports pending changes, syncing, and synced', async () => {
    await engine.save('tasks', task('t1', 'x'))
    await engine.flush()
    expect(statuses.some((s) => s.pending === 1)).toBe(true)
    expect(statuses.some((s) => s.state === 'syncing')).toBe(true)
    expect(statuses.at(-1)).toEqual({ state: 'synced', pending: 0 })
  })

  it('a change the server refused is retried on the next sync, so captures are never stranded', async () => {
    remote.rejectNext = 'relation "public.inbox" does not exist'
    await engine.save('inbox', { id: 'n1', body: 'saved before the table existed', deleted_at: null })
    await engine.flush()
    expect(engine.getStatus().state).toBe('error')
    expect(remote.tables.inbox.has('n1')).toBe(false)

    await engine.sync() // e.g. next app start, after the migration is applied
    expect(remote.tables.inbox.get('n1')?.body).toBe('saved before the table existed')
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 })
  })

  it('reports an error and keeps going when the server refuses one change', async () => {
    remote.refuse.add('bad')
    await engine.save('tasks', task('bad', 'x'))
    await engine.save('tasks', task('good', 'y'))
    await engine.flush()
    expect(remote.tables.tasks.has('good')).toBe(true)
    expect(engine.getStatus().state).toBe('error')
    expect((await db.outbox.toArray())[0]?.error).toMatch(/refused bad/)
  })

  it('SPEC §5 Comments: a reply that goes up before the comment it answers is sent again once that comment is there', async () => {
    const comment = (id: string, parent_id: string | null) => ({ id, user_id: 'u', item_id: 'i1', bucket_id: 'b1', parent_id, body: id, deleted_at: null })
    remote.online = false
    await engine.save('vault_comments', comment('c1', null))
    await engine.save('vault_comments', comment('r1', 'c1'))
    await engine.patch('vault_comments', 'c1', () => ({ body: 'edited', edited_at: '2026-12-30T10:00:00Z' }))
    // The server refuses a reply while its comment isn't there (vault_comment_rules).
    const upsert = remote.upsert.bind(remote)
    remote.upsert = async (table, row) => {
      const parent = (row as { parent_id?: string | null }).parent_id
      if (parent && !remote.tables.vault_comments.has(parent)) throw new Error('Replies answer a comment on the same item')
      return upsert(table, row)
    }
    remote.online = true
    await engine.flush()
    expect([...remote.tables.vault_comments.keys()].sort()).toEqual(['c1', 'r1'])
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 })
  })
})

describe('Spec §5 Shared events: invitations change only through server functions', () => {
  it('the device refuses to write an invitation directly', async () => {
    const invite = { id: 'i1', user_id: 'u', event_id: 'e1', response: 'yes', deleted_at: null } as never
    await expect(engine.save('event_invites', invite)).rejects.toThrow(/read-only/)
    await expect(engine.patch('event_invites', 'i1', () => ({}))).rejects.toThrow(/read-only/)
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('Spec §7: deleted rows do not pile up on the device', () => {
  it('a row deleted over 30 days ago is removed; a recent one and one with a change queued are kept', async () => {
    const now = Date.parse('2026-11-11T12:00:00Z')
    const old = new Date(now - 31 * 86_400_000).toISOString()
    const alert = (id: string, deletedAt: string | null): NotificationRow => ({
      id, kind: 'perfect_day', item_id: null, title: 'x', body: '', url: '/', local_date: '2026-09-01', sent_at: old, deleted_at: deletedAt,
    })
    await db.notifications.bulkPut([alert('old', old), alert('recent', new Date(now - 86_400_000).toISOString()), alert('live', null), alert('queued', old)])
    await db.outbox.add({ table: 'notifications', rowId: 'queued', row: alert('queued', old) })
    await engine.purgeDeleted(now)
    expect((await db.notifications.toArray()).map((n) => n.id).sort()).toEqual(['live', 'queued', 'recent'])
  })
})

describe('SPEC §5 Dashboard Daily Quest: picks are kept 7 days', () => {
  it('a pick over 7 days old is removed; a week-old one and one with a change queued are kept', async () => {
    const now = Date.parse('2026-11-11T12:00:00Z')
    const pick = (id: string, date: string): DailyQuestRow => ({ id, date, kind: 'quest', item_id: 'q', deleted_at: null })
    await db.daily_quests.bulkPut([pick('old', '2026-11-03'), pick('week', '2026-11-04'), pick('queued', '2026-11-01')])
    await db.outbox.add({ table: 'daily_quests', rowId: 'queued', row: pick('queued', '2026-11-01') })
    await engine.purgeDeleted(now)
    expect((await db.daily_quests.toArray()).map((r) => r.id).sort()).toEqual(['queued', 'week'])
  })
})

describe('SPEC §4 Keeping the database small: devices match the server', () => {
  const tally: LifetimeTallyRow = {
    id: 'tally', tasks_created: 0, tasks_completed: 0, habits_created: 0, habit_checkins: 0, routines_finished: 0, quests_finished: 0,
    quest_energies: [], quest_months: {}, vault_items: 0, vault_buckets: 0, adulting_cancelled_months: [], best_habit_streak: 0, best_routine_streak: 0,
    deleted_before: '2026-09-01T00:00:00Z', finished_before: '2025-11-01T00:00:00Z', deleted_at: null,
  }
  const deleted = (id: string, at: string): TaskRow => ({ ...task(id, id), deleted_at: at })

  it('after a sync the device removes rows the tally counts (with their children), but keeps one with a change queued', async () => {
    await db.tasks.bulkPut([deleted('counted', '2026-06-01T00:00:00Z'), deleted('queued', '2026-06-01T00:00:00Z'), deleted('lately', '2026-10-01T00:00:00Z'), task('live', 'live')])
    await db.habits.put({ id: 'walk', title: 'Walk', weekdays: [1], start_date: '2026-01-01', deleted_at: '2026-06-01T00:00:00Z' } as never)
    const log: HabitLogRow = { id: 'walked', habit_id: 'walk', date: '2026-01-05', status: 'completed', completed_at: '2026-01-05T12:00:00Z', deleted_at: null }
    await db.habit_logs.put(log)
    await db.outbox.add({ table: 'tasks', rowId: 'queued', row: deleted('queued', '2026-06-01T00:00:00Z') })
    const now = Date.parse('2026-11-11T12:00:00Z')

    await engine.purgeDeleted(now) // the tally hasn't downloaded: nothing is known to be counted
    expect(await db.tasks.count()).toBe(4)

    await db.lifetime_tally.put(tally)
    await db.meta.put({ key: 'downloaded:lifetime_tally', value: 'yes' })
    await engine.purgeDeleted(now)
    expect((await db.tasks.toArray()).map((t) => t.id).sort()).toEqual(['lately', 'live', 'queued'])
    expect(await db.habits.count()).toBe(0)
    expect(await db.habit_logs.count()).toBe(0)
  })

  it('a device that has not synced for 80 days downloads everything and drops rows the server no longer has', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-11-11T12:00:00Z'))
      remote.tables.tasks.set('kept', { ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' })
      await db.tasks.bulkPut([{ ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' }, task('removed', 'removed'), task('queued', 'queued')])
      await db.outbox.add({ table: 'tasks', rowId: 'queued', row: task('queued', 'queued') })
      await db.meta.put({ key: 'lastPullAt', value: new Date(Date.now() - 79 * 86_400_000).toISOString() })
      await engine.pull(['tasks'])
      expect(await db.tasks.get('removed')).toBeDefined()

      vi.setSystemTime(new Date(Date.now() + 81 * 86_400_000))
      await engine.pull(['tasks'])
      expect((await db.tasks.toArray()).map((t) => t.id).sort()).toEqual(['kept', 'queued'])
    } finally {
      vi.useRealTimers()
    }
  })

  const longAway = () => db.meta.put({ key: 'lastPullAt', value: new Date(Date.now() - 81 * 86_400_000).toISOString() })

  it('downloading only some tables (a Realtime change) does not put off the full download the others need', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-11-11T12:00:00Z'))
      await db.tasks.put({ ...task('removed', 'removed'), updated_at: '2026-06-01T00:00:00Z' })
      await db.meta.put({ key: 'lastPullAt', value: new Date(Date.now() - 79 * 86_400_000).toISOString() })
      await engine.pull(['notifications'])
      vi.setSystemTime(new Date(Date.now() + 2 * 86_400_000))
      await engine.pull()
      expect(await db.tasks.get('removed')).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a full download drops a row the server no longer has, even one newer than every row it still has', async () => {
    remote.tables.tasks.set('kept', { ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' })
    await db.tasks.bulkPut([{ ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' }, { ...task('removed', 'removed'), updated_at: '2026-06-01T00:00:00Z' }])
    await longAway()
    await engine.pull(['tasks'])
    expect((await db.tasks.toArray()).map((t) => t.id)).toEqual(['kept'])
  })

  it('pulls that start while a full download runs wait for it instead of downloading everything again', async () => {
    await longAway()
    let wholeDownloads = 0
    const pullSince = remote.pullSince.bind(remote)
    remote.pullSince = (async (table: 'tasks', since: string | null) => {
      if (table === 'tasks' && since === null) wholeDownloads++
      return pullSince(table, since)
    }) as typeof remote.pullSince
    await Promise.all([engine.pull(), engine.pull(['tasks']), engine.pull(['tasks'])])
    expect(wholeDownloads).toBe(1)
  })

  it('a full download keeps rows saved and uploaded while it ran', async () => {
    remote.tables.tasks.set('kept', { ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' })
    await db.tasks.put({ ...task('kept', 'kept'), updated_at: '2026-01-01T00:00:00Z' })
    await longAway()
    remote.online = false
    await engine.save('tasks', task('early', 'queued as the download started'))
    remote.online = true
    const pullSince = remote.pullSince.bind(remote)
    remote.pullSince = (async (table: 'tasks', since: string | null) => {
      const rows = await pullSince(table, since)
      if (table === 'tasks' && since === null) {
        await engine.save('tasks', task('later', 'saved during the download'))
        await engine.flush()
      }
      return rows
    }) as typeof remote.pullSince
    await engine.pull(['tasks'])
    expect((await db.tasks.toArray()).map((t) => t.id).sort()).toEqual(['early', 'kept', 'later'])
  })
})
