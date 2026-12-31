// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { live } from '@/sync/live'
import { logIdFor } from '@/habits/rules'
import { emptyEntry } from '@/journal/stats'

let remote: FakeRemote

beforeEach(() => {
  setActivePinia(createPinia())
  remote = new FakeRemote()
})

afterEach(async () => {
  const brain = useBrainStore()
  const db = brain.db
  brain.stop()
  await db?.delete()
})

describe('Spec §5 Quick capture: works offline; items are queued and synced later', () => {
  it('a capture made offline is on the device at once and reaches the server when back online', async () => {
    const brain = useBrainStore()
    brain.online = false
    remote.online = false
    brain.start(`u-${crypto.randomUUID()}`, remote)

    const rec = await brain.capture({ text: 'idea for a song', destination: 'later' })
    expect(await brain.db!.inbox.get(rec.id)).toMatchObject({ body: 'idea for a song' })
    expect(remote.tables.inbox.size).toBe(0)

    remote.online = true
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(remote.tables.inbox.get(rec.id)).toMatchObject({ body: 'idea for a song' }))
  })
})

describe('Spec §5: Decide later, then sort it when I have time', () => {
  it('filing an inbox item into a task removes it from the inbox (soft delete) and creates the task', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const later = await brain.capture({ text: 'renew passport', destination: 'later' })
    const task = await brain.fileOrphan(later.id, { destination: 'task' })

    expect((await brain.db!.inbox.get(later.id))?.deleted_at).toBeTruthy()
    expect(await brain.db!.tasks.get(task!.id)).toMatchObject({ title: 'renew passport', due_date: null })
  })

  it('SPEC §5 Orphans: deleting the last orphan counts as emptying Orphans (Trophies), like filing it', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const one = await brain.capture({ text: 'first', destination: 'later' })
    const two = await brain.capture({ text: 'second', destination: 'later' })
    const emptied = async () => (await brain.db!.activity_log.toArray()).filter((a) => a.kind === 'orphans_cleared' && !a.deleted_at).length

    await brain.removeOrphan(one.id)
    expect(await emptied()).toBe(0)
    await brain.removeOrphan(two.id)
    expect(await emptied()).toBe(1)
  })

  it('SPEC §2 Undo puts back everything the delete did: Undo on the last orphan takes back the emptied-Orphans count', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const only = await brain.capture({ text: 'only one', destination: 'later' })
    const emptied = async () => (await brain.db!.activity_log.toArray()).filter((a) => a.kind === 'orphans_cleared' && !a.deleted_at).length

    const undo = await brain.removeOrphan(only.id)
    await undo()
    expect(await brain.db!.inbox.get(only.id)).toMatchObject({ body: 'only one', deleted_at: null })
    expect(await emptied()).toBe(0)
    await brain.removeOrphan(only.id)
    expect(await emptied()).toBe(1)
  })
})

describe('Spec §7: changes from other devices arrive through Realtime', () => {
  it('a row another device saves while the app is open reaches this device without a reload', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    await vi.waitFor(() => expect(brain.syncedCount).toBe(1))

    remote.writeFromOtherDevice('quests', { id: 'q1', title: 'learn to juggle', status: 'open', deleted_at: null })
    remote.writeFromOtherDevice('quests', { id: 'q1', title: 'learn to juggle three balls', status: 'open', deleted_at: null })
    await vi.waitFor(() => expect(brain.db!.quests.get('q1')).resolves.toMatchObject({ title: 'learn to juggle three balls' }), { timeout: 3000 })
  })
})

describe('Spec §5 Habits: misses are never invented on a device that has not downloaded the history', () => {
  it('a fresh device waits for the habit history before recording misses', async () => {
    const habit = { id: '3f2b6c1e-9a7d-4c2e-8b1a-0f9e8d7c6b5a', title: 'Walk', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', deleted_at: null }
    remote.writeFromOtherDevice('habits', habit)
    for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) {
      remote.writeFromOtherDevice('habit_logs', { id: `log-${date}`, habit_id: habit.id, date, status: 'completed', completed_at: `${date}T15:00:00Z`, deleted_at: null })
    }
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const now = new Date('2026-11-04T01:00:00Z') // Nov 3, 8 pm in New York

    await brain.refreshHabits([habit], now, 'America/New_York') // before the download finishes: must do nothing
    expect([...remote.tables.habit_logs.values()].filter((l) => l.status === 'missed')).toEqual([])

    await vi.waitFor(() => expect(brain.habitsReady).toBe(true))
    // The history can land before the habit itself, and the streak is saved onto the habit's row.
    await vi.waitFor(async () => expect(await brain.db!.habits.get(habit.id)).toBeTruthy())
    await brain.refreshHabits([habit], now, 'America/New_York')
    expect([...remote.tables.habit_logs.values()].filter((l) => l.status === 'missed')).toEqual([])
    expect((await brain.db!.habits.get(habit.id))?.current_streak).toBe(3)
  })
})

describe('SPEC §5 Habits: a day I checked in on another device is never recorded as missed', () => {
  const now = new Date('2026-11-04T12:00:00Z')
  const habit = { id: '3f2b6c1e-9a7d-4c2e-8b1a-0f9e8d7c6b5a', title: 'Walk', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', deleted_at: null }
  const checkIn = (date: string) => ({ id: logIdFor(habit.id, date), habit_id: habit.id, date, status: 'completed' as const, completed_at: `${date}T15:00:00Z`, deleted_at: null })
  const serverLog = (date: string) => remote.tables.habit_logs.get(logIdFor(habit.id, date))

  /** This device has caught up to Nov 2; `later` is checked in elsewhere without this device hearing of it. */
  async function behind(later: string[]) {
    remote.writeFromOtherDevice('habits', habit)
    for (const date of ['2026-11-01', '2026-11-02']) remote.writeFromOtherDevice('habit_logs', checkIn(date))
    remote.subscribe = () => () => true // asleep: no Realtime
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    await vi.waitFor(() => expect(brain.syncedCount).toBe(1))
    for (const date of later) await remote.upsert('habit_logs', checkIn(date))
    return brain
  }
  const streak = async () => (await useBrainStore().db!.habits.get(habit.id))?.current_streak

  it.each([
    { name: 'checked in elsewhere: the check-in is downloaded and counts', later: ['2026-11-03'], status: 'completed', current: 3 },
    { name: 'not checked in anywhere: the miss is recorded', later: [], status: 'missed', current: 0 },
  ])('$name', async ({ later, status, current }) => {
    const brain = await behind(later)
    await brain.refreshHabits([habit], now, 'UTC')
    await vi.waitFor(() => expect(serverLog('2026-11-03')).toMatchObject({ status }))
    expect(await brain.db!.habit_logs.get(logIdFor(habit.id, '2026-11-03'))).toMatchObject({ status })
    expect(await streak()).toBe(current)
  })

  it('checking in today counts yesterday’s check-in from another device toward the streak', async () => {
    const brain = await behind(['2026-11-03'])
    await brain.toggleHabit(habit, now, 'UTC')
    await vi.waitFor(async () => expect(await streak()).toBe(4))
    expect(serverLog('2026-11-03')).toMatchObject({ status: 'completed' })
  })

  it('offline, nothing is recorded until the server can be asked', async () => {
    const brain = await behind(['2026-11-03'])
    remote.online = false
    await brain.refreshHabits([habit], now, 'UTC')
    expect(await brain.db!.habit_logs.get(logIdFor(habit.id, '2026-11-03'))).toBeUndefined()
    remote.online = true
    await brain.refreshHabits([habit], now, 'UTC')
    expect(await streak()).toBe(3)
  })

  it('a check-in I took back, then missed, uploads as missed', async () => {
    const brain = await behind([])
    const evening = new Date('2026-11-03T18:00:00Z')
    await brain.toggleHabit(habit, evening, 'UTC')
    await brain.toggleHabit(habit, evening, 'UTC')
    await vi.waitFor(() => expect(serverLog('2026-11-03')?.deleted_at).toBeTruthy())
    await brain.refreshHabits([habit], now, 'UTC')
    await vi.waitFor(() => expect(serverLog('2026-11-03')).toMatchObject({ status: 'missed', deleted_at: null }))
  })

  it('a device already stuck on a refused miss drops it on the next sync and gets the check-in back', async () => {
    const brain = await behind(['2026-11-03'])
    await brain.syncNow() // its last pull is now newer than the check-in
    await remote.upsert('habit_logs', checkIn('2026-11-04'))
    await brain.syncNow()
    const miss = { id: logIdFor(habit.id, '2026-11-03'), habit_id: habit.id, date: '2026-11-03', status: 'missed' as const, deleted_at: null }
    await brain.db!.habit_logs.put(miss)
    await brain.db!.outbox.add({ table: 'habit_logs', rowId: miss.id, row: miss })

    await brain.syncNow()
    expect(brain.status).toEqual({ state: 'synced', pending: 0 })
    expect(await brain.db!.habit_logs.get(miss.id)).toMatchObject({ status: 'completed' })
    expect(serverLog('2026-11-03')).toMatchObject({ status: 'completed' })
  })
})

describe('Spec §5 Journal: one entry per day, even when saves happen at once', () => {
  it('writing, the tomorrow box and two quick Yes/No taps all land in a single entry, in order', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const now = new Date('2026-11-10T15:00:00Z')
    await Promise.all([
      brain.saveJournalBody('2026-11-10', '<p>A good day</p>', now, 'UTC'),
      brain.saveJournalFields('2026-11-10', { tomorrow: '<p>Sleep early</p>' }, now, 'UTC'),
      brain.saveJournalFields('2026-11-10', { better_than_yesterday: true }, now, 'UTC'),
      brain.saveJournalFields('2026-11-10', { better_than_yesterday: false }, now, 'UTC'),
    ])
    const entries = (await brain.db!.journal_entries.where('date').equals('2026-11-10').toArray()).filter((e) => !e.deleted_at)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ body: '<p>A good day</p>', tomorrow: '<p>Sleep early</p>', better_than_yesterday: false })
  })

  it('SPEC §5 Journal, Important days: marking a day makes its entry if needed; marking one the app wrote keeps it the app’s', async () => {
    const brain = useBrainStore()
    const me = `u-${crypto.randomUUID()}`
    brain.start(me, remote)
    const now = new Date('2026-11-10T15:00:00Z')
    await brain.markJournalImportant('2026-11-10', true, now, 'UTC')
    await brain.db!.journal_entries.put({ ...emptyEntry(me, '2026-11-08', true), stats_final: true })
    await brain.markJournalImportant('2026-11-08', true, now, 'UTC')
    await brain.markJournalImportant('2026-11-10', false, now, 'UTC')
    const rows = (await brain.db!.journal_entries.toArray()).filter((e) => !e.deleted_at).sort((a, b) => a.date.localeCompare(b.date))
    expect(rows).toMatchObject([
      { date: '2026-11-08', important: true, auto: true },
      { date: '2026-11-10', important: false, auto: false },
    ])
  })
})

describe('SPEC §5 The Vault, Default bucket: I have at most one', () => {
  it('making another bucket my default moves it there, between my own and shared buckets, keeping my star', async () => {
    const brain = useBrainStore()
    const me = `u-${crypto.randomUUID()}`
    brain.start(me, remote)
    const mine = await brain.createBucket('Groceries')
    const other = await brain.createBucket('Books')
    await brain.db!.vault_buckets.put({ id: 'shared', user_id: 'alice', name: 'Hardware', position: 0, deleted_at: null })
    await brain.db!.vault_stars.put({ id: 'my-star', user_id: me, bucket_id: 'shared', deleted_at: null })
    const defaults = async () => [
      ...(await brain.db!.vault_buckets.toArray()).filter((b) => b.is_default).map((b) => b.id),
      ...(await brain.db!.vault_stars.toArray()).filter((s) => s.is_default).map((s) => s.bucket_id),
    ]

    await brain.setDefaultBucket(mine.id)
    await brain.setDefaultBucket(other.id)
    expect(await defaults()).toEqual([other.id])
    await brain.setDefaultBucket('shared')
    expect(await defaults()).toEqual(['shared'])
    expect(await brain.db!.vault_stars.get('my-star')).toMatchObject({ starred: true, is_default: true })
    await brain.setDefaultBucket(mine.id)
    expect(await defaults()).toEqual([mine.id])
    await brain.setDefaultBucket(null)
    expect(await defaults()).toEqual([])
  })
})

describe('Spec §5 The Vault: bucket picker can create a new bucket', () => {
  it('a new bucket goes after the existing ones', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, remote)
    const first = await brain.createBucket('Books')
    const second = await brain.createBucket('Shows')
    expect(second.position).toBe(first.position + 1)
  })
})

describe('Spec §5 Dashboard Up next and priority reminders: "Do it" and slide to complete never undo', () => {
  const now = new Date('2026-11-10T12:00:00Z')
  type Brain = ReturnType<typeof useBrainStore>
  // Up next's "Do it" and the slide, for each kind: a second tap (or a suggestion not yet refreshed) must leave it done.
  const ways = {
    habit: {
      upNext: (b: Brain, id: string) => b.db!.habits.get(id).then((h) => b.completeHabit(h!, now)),
      slide: (b: Brain, id: string) => b.completePriority({ kind: 'habit', id, title: 'Meds', description: null, date: '2026-11-10' }, now),
    },
    task: {
      upNext: (b: Brain, id: string) => b.completeTask(id, now),
      slide: (b: Brain, id: string) => b.completePriority({ kind: 'task', id, title: 'Stamps', description: null, date: '2026-11-10' }, now),
    },
  }
  async function add(brain: Brain, kind: 'habit' | 'task') {
    if (kind === 'habit') return (await brain.addHabit({ title: 'Meds', start_date: '2026-11-01' }, new Date('2026-11-01T12:00:00Z'), 'UTC'))!.id
    return (await brain.addTask({ title: 'Stamps', due_date: '2026-11-10', priority: 3, source: 'manual' }, now))!.id
  }
  async function isDone(brain: Brain, kind: 'habit' | 'task', id: string) {
    if (kind === 'task') return (await brain.db!.tasks.get(id))?.status === 'done'
    return live(await brain.db!.habit_logs.where('habit_id').equals(id).toArray()).some((l) => l.status === 'completed')
  }

  it.each([
    ['habit', 'upNext'],
    ['habit', 'slide'],
    ['task', 'upNext'],
    ['task', 'slide'],
  ] as const)('a %s completed twice through %s stays done', async (kind, way) => {
    const brain = useBrainStore()
    const uid = `u-${crypto.randomUUID()}`
    brain.start(uid, remote)
    const id = await add(brain, kind)
    await ways[kind][way](brain, id)
    await ways[kind][way](brain, id)
    expect(await isDone(brain, kind, id)).toBe(true)
  })
})
