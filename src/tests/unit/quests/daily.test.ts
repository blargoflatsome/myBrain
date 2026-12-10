import { describe, expect, it } from 'vitest'
import { dailyQuestId, dailyShown, pickDaily } from '@/quests/daily'
import type { DailyQuestRow, QuestRow, TaskRow } from '@/sync/types'

const USER = '123e4567-e89b-12d3-a456-426614174000'
const quest = (id: string, extra: Partial<QuestRow> = {}): QuestRow => ({ id, title: id, status: 'open', deleted_at: null, ...extra })
const task = (id: string, extra: Partial<TaskRow> = {}): TaskRow => ({ id, title: id, due_date: null, status: 'open', source: 'manual', priority: 1, deleted_at: null, include_in_quests: true, ...extra })
const row = (kind: DailyQuestRow['kind'], item_id: string): DailyQuestRow => ({ id: dailyQuestId(USER, '2026-12-09'), user_id: USER, date: '2026-12-09', kind, item_id, deleted_at: null })

describe('SPEC §5 Dashboard, Daily Quest: the pick', () => {
  it('the day has the same row id on every device, and a different one each day', () => {
    expect(dailyQuestId(USER, '2026-12-09')).toBe(dailyQuestId(USER, '2026-12-09'))
    expect(dailyQuestId(USER, '2026-12-09')).not.toBe(dailyQuestId(USER, '2026-12-10'))
    expect(dailyQuestId(USER, '2026-12-09')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('is drawn from the Random Quest pool: quests, and ticked tasks and sub-tasks (a sub-task as one)', () => {
    const tasks = [task('step', { parent_id: 'p' }), task('plain', { include_in_quests: false })]
    expect(pickDaily([], tasks, '2026-12-09', USER, () => 0)).toMatchObject({ kind: 'sub_task', item_id: 'step' })
    expect(pickDaily([quest('q')], [], '2026-12-09', USER, () => 0)).toMatchObject({ kind: 'quest', item_id: 'q' })
  })

  it('an empty pool makes no pick', () => {
    expect(pickDaily([quest('q', { status: 'accepted' })], [task('t', { include_in_quests: false })], '2026-12-09', USER)).toBeNull()
  })
})

describe('SPEC §5 Dashboard, Daily Quest: what it shows', () => {
  const zone = 'America/New_York'
  it.each([
    ['a quest deleted elsewhere', row('quest', 'q'), [quest('q', { deleted_at: '2026-12-09T12:00:00Z' })], []],
    ['a quest done earlier today', row('quest', 'q'), [quest('q', { completed_at: '2026-12-09T15:00:00Z' })], []],
    ['a task completed elsewhere', row('task', 't'), [], [task('t', { status: 'done' })]],
    ['a sub-task deleted elsewhere', row('sub_task', 't'), [], [task('t', { deleted_at: '2026-12-09T12:00:00Z' })]],
    ['a pick that is gone', row('task', 'gone'), [], []],
  ])('%s shows as done', (_, daily, quests, tasks) => {
    expect(dailyShown(daily, quests, tasks, zone).state).toBe('done')
  })

  it('a quest done on an earlier day is open again, and a sub-task shows with its Parent Task', () => {
    expect(dailyShown(row('quest', 'q'), [quest('q', { completed_at: '2026-12-01T15:00:00Z' })], [], zone).state).toBe('open')
    expect(dailyShown(row('sub_task', 's'), [], [task('p', { title: 'Garage' }), task('s', { parent_id: 'p' })], zone)).toMatchObject({ state: 'open', kind: 'sub_task', parentTitle: 'Garage' })
  })
})
