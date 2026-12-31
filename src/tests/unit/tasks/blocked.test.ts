// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { TaskRow } from '@/sync/types'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { taskRow } from '@/tests/support/rows'
import { blockChange, cancelChange, completeChange, reopenChange, unblockChange } from '@/tasks/changes'
import { blockedTasks, tasksForDay, undatedTasks } from '@/tasks/rules'
import { calendarItems } from '@/events/rules'
import { tasksInDraw } from '@/quests/picker'
import { dailyShown } from '@/quests/daily'
import { yesterdayLeftovers } from '@/dashboard/stats'
import { duePriorities } from '@/reminders/priority'

const NY = 'America/New_York'
const TODAY = '2026-11-10'
const NOW = new Date('2026-11-10T19:00:00Z') // 2:00 pm in New York
const BLOCKED = '2026-11-08T15:00:00Z'
const task = (id: string, extra: Partial<TaskRow> = {}) => taskRow({ id, title: id, due_date: TODAY, created_at: '2026-11-01T00:00:00Z', ...extra })
const ids = (rows: { id: string }[]) => rows.map((r) => r.id)

describe('SPEC §5 Tasks, Blocked: a blocked task is paused, and so are the steps of a blocked Parent Task', () => {
  const all = [
    task('free'),
    task('stuck', { blocked_at: BLOCKED, due_by: TODAY, include_in_quests: true }),
    task('P', { due_date: null, blocked_at: '2026-11-07T15:00:00Z' }),
    task('step', { parent_id: 'P', include_in_quests: true, priority: 3, reminder_time: '08:00' }),
    task('late', { due_date: '2026-11-09', blocked_at: '2026-11-09T15:00:00Z', priority: 3, reminder_time: '08:00' }),
  ]

  it.each<[string, string[]]>([
    ['Today, even near a deadline', ids(tasksForDay(all, TODAY, TODAY, NY)).filter((id) => id !== 'free')],
    ['Misc.', ids(undatedTasks(all, TODAY, NY))],
    ['the Calendar', calendarItems({ tasks: all, events: [] }, TODAY, TODAY).map((i) => i.extendedProps.itemId).filter((id) => id !== 'free')],
    ['the quest draw', ids(tasksInDraw(all, TODAY))],
    ["Yesterday's leftovers", ids(yesterdayLeftovers(all, TODAY))],
    ['full-screen reminders, deadline included', ids(duePriorities([], [], all, [], NOW, NY))],
  ])('leaves %s', (_, left) => expect(left).toEqual([]))

  it('the Blocked tab lists the ones blocked themselves, the longest blocked first', () => {
    expect(ids(blockedTasks(all))).toEqual(['P', 'stuck', 'late'])
  })

  it('a Daily Quest blocked after it was picked says so instead of looking done', () => {
    const pick = { id: 'd', date: TODAY, kind: 'task' as const, item_id: 'stuck', deleted_at: null }
    expect(dailyShown(pick, [], all, NY)).toEqual({ state: 'blocked', title: 'stuck' })
  })
})

describe('SPEC §5 Tasks, Blocked: unblocking and finishing', () => {
  it.each<[string, string | null, string | null]>([
    ['a day still to come is kept', '2026-11-15', '2026-11-15'],
    ['a day that passed becomes today, so carry-over starts again', '2026-11-03', TODAY],
    ['no date stays undated', null, null],
  ])('%s', (_, due_date, after) => {
    const [row] = unblockChange(task('a', { due_date, blocked_at: BLOCKED, blocked_reason: 'parts' }), [], NOW, NY).rows
    expect(row).toMatchObject({ due_date: after, blocked_at: null, blocked_reason: null })
  })

  it('a Parent Task brings back its late steps, but not one blocked by itself', () => {
    const all = [task('P', { blocked_at: BLOCKED }), task('late', { parent_id: 'P', due_date: '2026-11-03' }), task('own', { parent_id: 'P', due_date: '2026-11-03', blocked_at: BLOCKED })]
    const { rows } = unblockChange(all[0]!, all, NOW, NY)
    expect(rows.map((r) => [r.id, r.due_date])).toEqual([['P', TODAY], ['late', TODAY]])
  })

  it('completing pauses the block and reopening brings it back, on the task and on the steps that went with it', () => {
    const block = { blocked_at: BLOCKED, blocked_reason: 'parts' }
    const all = [task('P', block), task('own', { parent_id: 'P', ...block }), task('free', { parent_id: 'P' })]
    const done = completeChange(all[0]!, all, NOW)
    expect(done.map((t) => t.status)).toEqual(['done', 'done', 'done'])
    expect(ids(blockedTasks(done))).toEqual([])
    expect(ids(tasksForDay(done, TODAY, TODAY, NY))).toHaveLength(3)

    const back = reopenChange(done[0]!, done)
    expect(back).toMatchObject([{ id: 'P', status: 'open', ...block }, { id: 'free', status: 'open' }, { id: 'own', status: 'open', ...block }])
    expect(ids(blockedTasks(back))).toEqual(['P', 'own'])
  })

  it('cancelling clears the block', () => {
    const stuck = task('a', { blocked_at: BLOCKED, blocked_reason: 'parts' })
    expect(cancelChange(stuck, [stuck])[0]).toMatchObject({ status: 'cancelled', blocked_at: null, blocked_reason: null })
  })

  it('changing the reason keeps when it was blocked; a done task can not be blocked', () => {
    expect(blockChange(task('a', { blocked_at: BLOCKED }), ' new ', NOW)).toMatchObject({ blocked_at: BLOCKED, blocked_reason: 'new' })
    expect(blockChange(task('a', { status: 'done' }), 'x', NOW)).toBeNull()
  })
})

describe('SPEC §5 Tasks, Blocked: the saved change', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(async () => {
    const brain = useBrainStore()
    const db = brain.db
    brain.stop()
    await db?.delete()
  })

  it('unblocking never sets a reminder off at once, and Undo blocks it again on its old day', async () => {
    const brain = useBrainStore()
    brain.start(`u-${crypto.randomUUID()}`, new FakeRemote())
    const db = brain.db!
    const { id } = (await brain.addTask({ title: 'Call the shop', source: 'manual' }))!
    // Its reminder was days ago, so on any clock today's time (midnight) has gone.
    await brain.saveTask({ ...(await db.tasks.get(id))!, priority: 3, due_date: '2026-11-03', reminder_time: '00:00' })
    const ringing = async () => ids(duePriorities([], [], await db.tasks.toArray(), await db.reminder_state.toArray(), new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone))
    expect(await ringing()).toEqual([id])

    await brain.blockTask(id, 'the shop reopens')
    expect(await ringing()).toEqual([])
    const undo = await brain.unblockTask(id)
    expect((await db.tasks.get(id))!.blocked_at).toBeNull()
    expect(await ringing()).toEqual([])
    await undo()
    expect(await db.tasks.get(id)).toMatchObject({ due_date: '2026-11-03', blocked_reason: 'the shop reopens' })
  })
})
