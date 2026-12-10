import { describe, expect, it } from 'vitest'
import type { TaskRow } from '@/sync/types'
import { MAX_SUBTASKS, allStepsDone, hasRoomForStep, movedSteps, neighbourStep, newStepRow, openSubtasks, parentTitle, stepAfterComplete, stepProgress, subtaskCount, subtaskRefusal, subtasksOf } from '@/tasks/subtasks'
import { undatedTasks } from '@/tasks/rules'

const ME = 'me'
const task = (id: string, over: Partial<TaskRow> = {}): TaskRow => ({
  id, user_id: ME, title: id, due_date: null, status: 'open', source: 'manual', priority: 1, deleted_at: null, created_at: '2026-12-01T00:00:00Z', ...over,
})
const step = (id: string, over: Partial<TaskRow> = {}) => task(id, { parent_id: 'P', ...over })
const doneAt = (id: string, at: string, order = 0) => step(id, { status: 'done', completed_at: at, sort_order: order })
const ids = (rows: TaskRow[]) => rows.map((t) => t.id)

describe('Spec §5 Sub-tasks: the Parent Task lists its sub-tasks in my order, completed ones at the bottom in completion order', () => {
  it('open ones by my order, then done ones by when they were completed (not by their place)', () => {
    const rows = [
      doneAt('done-late', '2026-12-05T10:00:00Z', 0),
      step('b', { sort_order: 2 }),
      doneAt('done-early', '2026-12-04T10:00:00Z', 9),
      step('a', { sort_order: 1 }),
    ]
    expect(ids(subtasksOf('P', rows))).toEqual(['a', 'b', 'done-early', 'done-late'])
  })

  it('leaves out deleted ones, cancelled ones and other tasks’ steps', () => {
    const rows = [step('a'), step('gone', { deleted_at: '2026-12-02T00:00:00Z' }), step('cancelled', { status: 'cancelled' }), task('x', { parent_id: 'Q' }), task('P')]
    expect(ids(subtasksOf('P', rows))).toEqual(['a'])
  })

  it('steps with the same place keep the order they were made in', () => {
    const rows = [step('second', { created_at: '2026-12-02T00:00:00Z' }), step('first', { created_at: '2026-12-01T00:00:00Z' })]
    expect(ids(subtasksOf('P', rows))).toEqual(['first', 'second'])
  })
})

describe('Spec §5 Sub-tasks: progress reads "2 of 5 steps" and the parent is never completed by its last step', () => {
  const rows = [step('a', { sort_order: 1 }), doneAt('b', '2026-12-04T00:00:00Z'), doneAt('c', '2026-12-05T00:00:00Z'), step('d', { sort_order: 2 }), step('e', { sort_order: 3 })]

  it('counts the done ones out of all the listed ones', () => {
    expect(stepProgress('P', rows)).toEqual({ done: 2, total: 5 })
  })

  it('has no progress for a task without sub-tasks', () => {
    expect(stepProgress('P', [task('P')])).toBeNull()
    expect(allStepsDone('P', [task('P')])).toBe(false)
  })

  it('offers "Complete the task?" only once every step is done', () => {
    expect(allStepsDone('P', rows)).toBe(false)
    expect(allStepsDone('P', [doneAt('b', '2026-12-04T00:00:00Z'), doneAt('c', '2026-12-05T00:00:00Z')])).toBe(true)
  })
})

describe('Spec §5 Sub-tasks: Prev and Next step through the open sub-tasks and stop at the ends', () => {
  const rows = [step('a', { sort_order: 1 }), doneAt('skipped', '2026-12-04T00:00:00Z'), step('b', { sort_order: 2 }), step('c', { sort_order: 3 })]
  const open = openSubtasks('P', rows)

  it('skips completed ones', () => {
    expect(neighbourStep(open, 'a', 'next')?.id).toBe('b')
    expect(neighbourStep(open, 'c', 'prev')?.id).toBe('b')
  })

  it('is disabled at the ends: it does not wrap', () => {
    expect(neighbourStep(open, 'a', 'prev')).toBeNull()
    expect(neighbourStep(open, 'c', 'next')).toBeNull()
  })

  it('a completed step has no neighbours', () => {
    expect(neighbourStep(open, 'skipped', 'next')).toBeNull()
  })
})

describe('Spec §5 Sub-tasks: at most 20 sub-tasks, one level deep, under a task of mine', () => {
  const full = Array.from({ length: MAX_SUBTASKS }, (_, i) => step(`s${i}`))
  const parent = task('P')

  it('the 21st is refused, and done steps still count', () => {
    expect(MAX_SUBTASKS).toBe(20)
    expect(hasRoomForStep('P', full.slice(1))).toBe(true)
    expect(hasRoomForStep('P', full)).toBe(false)
    expect(subtaskRefusal(task('new'), parent, [parent, ...full])).toBe('full')
    expect(subtaskCount('P', [...full.slice(1), doneAt('d', '2026-12-04T00:00:00Z')])).toBe(20)
  })

  it('a deleted step makes room', () => {
    const rows = full.map((s, i) => (i === 0 ? { ...s, deleted_at: '2026-12-02T00:00:00Z' } : s))
    expect(subtaskRefusal(task('new'), parent, [parent, ...rows])).toBeNull()
  })

  it('a step already under the parent is not refused for the parent being full', () => {
    expect(subtaskRefusal(full[0]!, parent, [parent, ...full])).toBeNull()
  })

  it('a sub-task can not have sub-tasks, and a task with sub-tasks can not become one', () => {
    expect(subtaskRefusal(task('new'), step('s'), [])).toBe('parent_is_subtask')
    expect(subtaskRefusal(task('Q'), parent, [parent, step('mine', { parent_id: 'Q' })])).toBe('has_subtasks')
  })

  it('a deleted or cancelled parent, another person’s task and a missing parent take no sub-task', () => {
    expect(subtaskRefusal(task('new'), task('P', { deleted_at: '2026-12-02T00:00:00Z' }), [])).toBe('parent_gone')
    expect(subtaskRefusal(task('new'), task('P', { status: 'cancelled' }), [])).toBe('parent_gone')
    expect(subtaskRefusal(task('new'), task('P', { user_id: 'bob' }), [])).toBe('no_parent')
    expect(subtaskRefusal(task('new'), null, [])).toBe('no_parent')
    expect(subtaskRefusal(task('P'), parent, [])).toBe('no_parent')
  })

  it('a done parent still takes one', () => {
    expect(subtaskRefusal(task('new'), task('P', { status: 'done' }), [])).toBeNull()
  })
})

describe('Spec §5 Sub-tasks, On the lists: an undated sub-task shows only inside its Parent Task', () => {
  it('Undated lists standalone tasks and Parent Tasks, never their undated steps', () => {
    expect(ids(undatedTasks([task('P'), step('a'), task('alone')]))).toEqual(['P', 'alone'])
  })
})

describe('Spec §5 Sub-tasks: Complete goes to the next open sub-task, or back to the Parent Task when none is left', () => {
  const open = [step('a', { sort_order: 0 }), step('b', { sort_order: 1 }), step('c', { sort_order: 2 })]
  it.each([
    ['a', 'b'],
    ['b', 'c'],
    // The last open one in order, with earlier ones still open: the first of those, so nothing is left behind.
    ['c', 'a'],
  ])('completing %s goes to %s', (from, to) => {
    expect(stepAfterComplete(open, from)?.id).toBe(to)
  })
  it('the only open sub-task goes back to the Parent Task (null)', () => {
    expect(stepAfterComplete([open[0]!], 'a')).toBeNull()
  })
})

describe('Spec §5 Sub-tasks: Move up, Move down and dragging keep my order', () => {
  const open = [step('a', { sort_order: 0 }), step('b', { sort_order: 1 }), step('c', { sort_order: 2 })]
  it('moving one place saves only the places that changed', () => {
    expect(movedSteps(open, 2, 1).map((t) => [t.id, t.sort_order])).toEqual([['c', 1], ['b', 2]])
  })
  it('an end that cannot move, or the same place, changes nothing', () => {
    expect(movedSteps(open, 0, -1)).toEqual([])
    expect(movedSteps(open, 1, 1)).toEqual([])
  })
})

describe('Spec §5 Sub-tasks: Add a step', () => {
  it('goes at the end of the order, after done ones too, uses the parent’s priority and is open and undated', () => {
    const tasks = [task('P', { priority: 3 }), step('a', { sort_order: 4, status: 'done' })]
    expect(newStepRow(tasks[0]!, '  Buy paint  ', tasks)).toMatchObject({ title: 'Buy paint', parent_id: 'P', sort_order: 5, priority: 3, status: 'open', due_date: null })
  })
  it('an empty title makes nothing', () => {
    expect(newStepRow(task('P'), '   ', [])).toBeNull()
  })
})

describe('Spec §5 Sub-tasks: a scheduled sub-task shows its Parent Task’s name', () => {
  it('is the parent’s title, or the one the TV was sent, and null for any other task', () => {
    expect(parentTitle(step('a'), [task('P', { title: 'Paint the room' })])).toBe('Paint the room')
    expect(parentTitle(step('a', { parent_title: 'From the TV' }), [])).toBe('From the TV')
    expect(parentTitle(task('alone'), [task('P')])).toBeNull()
  })
})
