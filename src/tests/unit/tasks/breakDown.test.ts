// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { TaskRow } from '@/sync/types'
import { breakDown } from '@/tasks/breakDown'
import { stepsIn } from '@/tasks/steps'
import { TITLE_MAX } from '@/lib/titles'

const NOW = new Date('2026-12-09T15:00:00Z')
const item = (text: string, done = false, nested = '') =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked=""' : ''}><span></span></label><div><p>${text}</p>${nested}</div></li>`
const list = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`
const task = (notes: string | null, over: Partial<TaskRow> = {}): TaskRow => ({
  id: 'T', user_id: 'me', title: 'Paint', notes, due_date: null, status: 'open', source: 'manual', priority: 1, deleted_at: null, ...over,
})
const planOf = (t: TaskRow, tasks: TaskRow[] = [t]) => {
  const plan = breakDown(t, tasks, NOW)
  if ('refused' in plan) throw new Error(plan.refused)
  return plan
}

describe('Spec §5 Sub-tasks, Break it down: each checklist item becomes a step and the checklist leaves the notes', () => {
  const notes = `<p>Before we start</p>${list(item('Buy paint', true), item('Tape the edges', false, list(item('Top edge'))))}`

  it('items in reading order (nested ones flat), ticked ones already done, unticked open', () => {
    const { steps } = planOf(task(notes))
    expect(steps.map((s) => [s.title, s.status, s.sort_order, s.parent_id])).toEqual([
      ['Buy paint', 'done', 0, 'T'],
      ['Tape the edges', 'open', 1, 'T'],
      ['Top edge', 'open', 2, 'T'],
    ])
    expect(steps[0]!.completed_at).toEqual(expect.any(String))
  })

  it('the rest of the notes stay, the checklist goes; notes with nothing else left become empty', () => {
    expect(planOf(task(notes)).notes).toContain('Before we start')
    expect(stepsIn(planOf(task(notes)).notes)).toEqual([])
    expect(planOf(task(list(item('Only')))).notes).toBeNull()
  })

  it('a long item is fitted to the title and keeps its full words in the step’s notes', () => {
    const long = 'x'.repeat(TITLE_MAX + 40)
    const [step] = planOf(task(list(item(long)))).steps
    expect(step!.title.length).toBeLessThanOrEqual(TITLE_MAX)
    expect(step!.notes).toBe(long)
  })

  it.each([
    ['no checklist', task('<p>Nothing</p>'), 'no_checklist'],
    ['21 items', task(list(...Array.from({ length: 21 }, (_, i) => item(`step ${i}`)))), 'too_many'],
    ['a task that already has steps', task(list(item('One'))), 'has_steps'],
    ['a step itself', task(list(item('One')), { parent_id: 'P' }), 'has_steps'],
  ])('refuses %s', (_name, t, refused) => {
    const tasks = refused === 'has_steps' && !t.parent_id ? [t, { ...task(null), id: 'S', parent_id: 'T' }] : [t]
    expect(breakDown(t, tasks, NOW)).toEqual({ refused })
  })

  it('exactly 20 items are allowed', () => {
    expect(planOf(task(list(...Array.from({ length: 20 }, (_, i) => item(`step ${i}`))))).steps).toHaveLength(20)
  })
})
