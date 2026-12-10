import { describe, expect, it } from 'vitest'
import type { QuestRow, TaskRow } from '@/sync/types'
import { acceptQuest, finishQuest, markPicked, matchingQuests, pickFromDraw, pickQuest, recentlyPicked, tasksInDraw } from '@/quests/picker'

function quest(id: string, over: Partial<QuestRow> = {}): QuestRow {
  return { id, title: id, status: 'open', deleted_at: null, ...over }
}
const ids = (qs: QuestRow[]) => qs.map((q) => q.id).sort()

describe('Spec §5 Random Quest: filter by energy available (Ugh < Fun < Needs setup < Medicated)', () => {
  const qs = [
    quest('ugh', { energy_level: 'ugh' }),
    quest('fun', { energy_level: 'fun' }),
    quest('setup', { energy_level: 'needs_setup' }),
    quest('med', { energy_level: 'medicated' }),
  ]
  it('Ugh offers only Ugh quests', () => expect(ids(matchingQuests(qs, { energy: 'ugh' }))).toEqual(['ugh']))
  it('Fun offers Ugh and Fun quests', () => expect(ids(matchingQuests(qs, { energy: 'fun' }))).toEqual(['fun', 'ugh']))
  it('Needs setup offers Ugh, Fun and Needs setup quests', () =>
    expect(ids(matchingQuests(qs, { energy: 'needs_setup' }))).toEqual(['fun', 'setup', 'ugh']))
  it('Medicated offers everything', () =>
    expect(ids(matchingQuests(qs, { energy: 'medicated' }))).toEqual(['fun', 'med', 'setup', 'ugh']))
})

describe('Spec §5 Random Quest: filter by time available', () => {
  const qs = [
    quest('30m', { time_bucket: '30m' }),
    quest('2h', { time_bucket: '2h' }),
    quest('half', { time_bucket: 'half_day' }),
    quest('full', { time_bucket: 'full_day' }),
  ]
  it('30 min offers only 30-minute quests', () => expect(ids(matchingQuests(qs, { time: '30m' }))).toEqual(['30m']))
  it('half a day offers anything up to half a day', () =>
    expect(ids(matchingQuests(qs, { time: 'half_day' }))).toEqual(['2h', '30m', 'half']))
  it('time and energy filters combine', () => {
    const mixed = [quest('a', { time_bucket: '30m', energy_level: 'medicated' }), quest('b', { time_bucket: '30m', energy_level: 'ugh' })]
    expect(ids(matchingQuests(mixed, { time: '30m', energy: 'ugh' }))).toEqual(['b'])
  })
})

describe('Spec §5 Random Quest: what can be picked', () => {
  it('untagged quests (e.g. from quick capture) match any filter', () => {
    expect(ids(matchingQuests([quest('captured')], { time: '30m', energy: 'ugh' }))).toEqual(['captured'])
  })
  it('accepted, done and deleted quests are never offered', () => {
    const qs = [quest('open'), quest('acc', { status: 'accepted' }), quest('done', { status: 'done' }), quest('del', { deleted_at: 'x' })]
    expect(ids(matchingQuests(qs))).toEqual(['open'])
  })
  it('returns nothing when no quest fits', () => {
    expect(pickQuest([quest('big', { time_bucket: 'full_day' })], { time: '30m' })).toBeNull()
  })
})

describe('Spec §5 Random Quest: the pick is random but skips the last 3 picked', () => {
  const qs = [
    quest('a', { last_picked_at: '2026-11-06T10:00:00Z' }),
    quest('b', { last_picked_at: '2026-11-06T11:00:00Z' }),
    quest('c', { last_picked_at: '2026-11-06T12:00:00Z' }),
    quest('d', { last_picked_at: '2026-11-01T09:00:00Z' }),
    quest('e'),
  ]

  it('the last 3 picked are a, b, c', () => expect([...recentlyPicked(qs)].sort()).toEqual(['a', 'b', 'c']))

  it('only d and e can come up, and the choice is random among them', () => {
    expect(pickQuest(qs, {}, () => 0)?.id).toBe('d')
    expect(pickQuest(qs, {}, () => 0.99)?.id).toBe('e')
  })

  it('if every match is recent, the least recently picked match is offered instead of nothing', () => {
    expect(pickQuest(qs.slice(0, 3), {}, () => 0)?.id).toBe('a')
  })

  it('re-rolling never shows the quest just picked when others fit', () => {
    let all = [quest('x'), quest('y'), quest('z'), quest('w')]
    let seen: string[] = []
    for (let i = 0; i < 4; i++) {
      const pick = pickQuest(all, {}, () => 0)!
      expect(seen.slice(-3)).not.toContain(pick.id)
      seen = [...seen, pick.id]
      all = all.map((q) => (q.id === pick.id ? markPicked(q, new Date(Date.UTC(2026, 10, 6, 12, i))) : q))
    }
    expect(new Set(seen).size).toBe(4)
  })
})

describe('Spec §5 Random Quest: accept, mark done, and pick history', () => {
  it('each pick counts toward times_picked and sets last_picked_at', () => {
    const q = markPicked(markPicked(quest('a'), new Date('2026-11-06T10:00:00Z')), new Date('2026-11-06T11:00:00Z'))
    expect(q).toMatchObject({ times_picked: 2, last_picked_at: '2026-11-06T11:00:00.000Z' })
  })
  it('accept moves a quest to in progress; mark done puts it back in the list to do again', () => {
    expect(acceptQuest(quest('a')).status).toBe('accepted')
    expect(finishQuest(acceptQuest(quest('a'))).status).toBe('open')
  })
})

describe('Spec §5 Random Quest: tasks in the draw', () => {
  const task = (id: string, due_date: string | null, extra: Partial<TaskRow> = {}): TaskRow => ({
    id, title: id, due_date, status: 'open', source: 'manual', priority: 1, deleted_at: null, include_in_quests: true, ...extra,
  })
  const tasks = [
    task('today', '2026-11-10'),
    task('carried', '2026-11-08'),
    task('undated', null),
    task('future', '2026-11-11'),
    task('done', '2026-11-10', { status: 'done' }),
    task('unticked', '2026-11-10', { include_in_quests: false }),
    task('never-set', null, { include_in_quests: undefined }),
    task('step-undated', null, { parent_id: 'today' }),
    task('step-future', '2026-11-12', { parent_id: 'today' }),
  ]

  it('only ticked, open tasks and sub-tasks due today, carried over or undated are in the draw (a sub-task stands alone)', () => {
    expect(tasksInDraw(tasks, '2026-11-10').map((t) => t.id).sort()).toEqual(['carried', 'step-undated', 'today', 'undated'])
  })

  it('tasks match any filter, alongside quests that fit', () => {
    const quests: QuestRow[] = [{ id: 'q', title: 'q', status: 'open', energy_level: 'medicated', deleted_at: null }]
    const draw = tasksInDraw(tasks, '2026-11-10')
    const seen = new Set([0, 0.3, 0.6, 0.99].map((r) => pickFromDraw(quests, draw, { energy: 'ugh', time: '30m' }, [], () => r)?.kind))
    expect(seen).toEqual(new Set(['task']))
    expect(pickFromDraw(quests, draw, {}, [], () => 0)).toEqual({ kind: 'quest', id: 'q' })
  })

  it('skips the tasks picked lately, and when everything is recent offers the one picked longest ago', () => {
    const draw = [task('a', null), task('b', null)]
    expect(pickFromDraw([], draw, {}, ['a'], () => 0)).toEqual({ kind: 'task', id: 'b' })
    expect(pickFromDraw([], draw, {}, ['b', 'a'], () => 0)).toEqual({ kind: 'task', id: 'b' })
  })
})
