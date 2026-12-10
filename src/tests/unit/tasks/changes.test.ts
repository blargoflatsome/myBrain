import { describe, expect, it } from 'vitest'
import type { TaskRow } from '@/sync/types'
import { cancelChange, completeChange, deleteIds, priorityChange, reopenChange } from '@/tasks/changes'

const NOW = new Date('2026-12-09T15:00:00Z')
const task = (id: string, over: Partial<TaskRow> = {}): TaskRow => ({
  id, user_id: 'me', title: id, due_date: null, status: 'open', source: 'manual', priority: 1, deleted_at: null, created_at: '2026-12-01T00:00:00Z', ...over,
})
const step = (id: string, over: Partial<TaskRow> = {}) => task(id, { parent_id: 'P', ...over })
const byId = (rows: TaskRow[], id: string) => rows.find((r) => r.id === id)!

describe('Spec §5 Sub-tasks: completing a Parent Task completes its open steps, marked as done with it', () => {
  const rows = [task('P'), step('open1', { sort_order: 1 }), step('open2', { sort_order: 2 }), step('mine', { status: 'done', completed_at: '2026-12-08T10:00:00Z' })]

  it('marks the open steps done at that moment and flags only them', () => {
    const saved = completeChange(rows[0]!, rows, NOW)
    expect(saved.map((r) => r.id).sort()).toEqual(['P', 'open1', 'open2'])
    expect(saved.every((r) => r.status === 'done' && r.completed_at === NOW.toISOString())).toBe(true)
    expect(byId(saved, 'open1').completed_with_parent).toBe(true)
    expect(byId(saved, 'P').completed_with_parent).toBe(false)
  })

  it('completing a step alone never completes its parent, even the last one', () => {
    const last = [task('P'), step('last'), step('before', { status: 'done', completed_at: '2026-12-08T10:00:00Z' })]
    expect(completeChange(last[1]!, last, NOW).map((r) => r.id)).toEqual(['last'])
  })

  it('a standalone task is only itself, and a task already done changes nothing', () => {
    expect(completeChange(task('alone'), [task('alone')], NOW).map((r) => r.id)).toEqual(['alone'])
    expect(completeChange(task('alone', { status: 'done' }), [], NOW)).toEqual([])
  })
})

describe('Spec §5 Sub-tasks: reopening a Parent Task reopens only the steps that were completed with it', () => {
  const rows = [
    task('P', { status: 'done', completed_at: '2026-12-09T15:00:00Z' }),
    step('with', { status: 'done', completed_at: '2026-12-09T15:00:00Z', completed_with_parent: true }),
    step('mine', { status: 'done', completed_at: '2026-12-08T10:00:00Z' }),
  ]

  it('the ones I ticked off myself stay done', () => {
    const saved = reopenChange(rows[0]!, rows)
    expect(saved.map((r) => r.id).sort()).toEqual(['P', 'with'])
    expect(saved.every((r) => r.status === 'open' && r.completed_at === null && !r.completed_with_parent)).toBe(true)
  })

  it('Mark Incomplete on a step reopens its done parent, with just that step open', () => {
    const saved = reopenChange(rows[1]!, rows)
    expect(saved.map((r) => r.id).sort()).toEqual(['P', 'with'])
    expect(byId(saved, 'P').status).toBe('open')
  })

  it('Mark Incomplete on a step of an open parent reopens only the step', () => {
    const open = [task('P'), step('s', { status: 'done', completed_at: '2026-12-09T15:00:00Z' })]
    expect(reopenChange(open[1]!, open).map((r) => r.id)).toEqual(['s'])
  })
})

describe('Spec §5 Sub-tasks: cancelling a Parent Task cancels its open steps; a step has no Cancel', () => {
  const rows = [task('P'), step('open1'), step('done', { status: 'done', completed_at: '2026-12-08T10:00:00Z' })]

  it('cancels the parent and its open steps, and leaves the done ones', () => {
    const saved = cancelChange(rows[0]!, rows)
    expect(saved.map((r) => r.id).sort()).toEqual(['P', 'open1'])
    expect(saved.every((r) => r.status === 'cancelled')).toBe(true)
  })

  it('does nothing for a sub-task', () => {
    expect(cancelChange(rows[1]!, rows)).toEqual([])
  })
})

describe('Spec §5 Sub-tasks, Deleting: a deleted Parent Task takes every step with it, a deleted step goes alone', () => {
  const rows = [task('P'), step('a'), step('done', { status: 'done' }), step('old', { deleted_at: '2026-12-02T00:00:00Z' }), task('other')]

  it('lists the parent and its steps not already deleted, to delete together so Undo brings all back', () => {
    expect(deleteIds(rows[0]!, rows)).toEqual(['P', 'a', 'done'])
  })

  it('a step is only itself', () => {
    expect(deleteIds(rows[1]!, rows)).toEqual(['a'])
  })
})

describe('Spec §5 Sub-tasks: a sub-task uses its Parent Task priority, from the app or Claude', () => {
  const rows = [task('P', { priority: 3 }), step('timed', { priority: 3, reminder_time: '09:00' }), step('gone', { priority: 3, deleted_at: '2026-12-08T10:00:00Z' })]

  it('a new priority goes to every live step, and a step loses its reminder when the parent is no longer High', () => {
    const saved = priorityChange(rows[0]!, { ...rows[0]!, priority: 1 }, rows)
    expect(saved.map((r) => [r.id, r.priority, r.reminder_time])).toEqual([['timed', 1, null]])
  })

  it('an unchanged priority, or a sub-task, carries nothing', () => {
    expect(priorityChange(rows[0]!, { ...rows[0]!, title: 'renamed' }, rows)).toEqual([])
    expect(priorityChange(rows[1]!, { ...rows[1]!, priority: 1 }, rows)).toEqual([])
  })
})
