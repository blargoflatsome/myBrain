import { describe, expect, it } from 'vitest'
import { addStep, openSteps, setStepDone, stepCount, stepsIn } from '@/tasks/steps'
import { groupByTag } from '@/tasks/rules'
import type { ItemTagRow, TagRow, TaskRow } from '@/sync/types'

const item = (text: string, done = false, nested = '') =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked=""' : ''}><span></span></label><div><p>${text}</p>${nested}</div></li>`
const list = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`
const NOTES = `<p>Before we start</p>${list(item('Buy paint', true), item('Tape the edges', false, list(item('Top edge'))))}`

describe('SPEC §5 Tasks, Steps: the checklist in a task’s notes', () => {
  it('every checklist item is a step, nested ones too, each with its own words', () => {
    expect(stepsIn(NOTES)).toEqual([
      { text: 'Buy paint', done: true, index: 0 },
      { text: 'Tape the edges', done: false, index: 1 },
      { text: 'Top edge', done: false, index: 2 },
    ])
    expect(stepCount(NOTES)).toEqual({ done: 1, total: 3 })
    expect(stepCount('<p>No checklist</p>')).toBeNull()
  })

  it('an empty checklist line (a new one, or Enter at the end) is not a step, and ticking still finds the right one', () => {
    const notes = list(item(''), item('Sand'), item('  '))
    expect(stepCount(notes)).toEqual({ done: 0, total: 1 })
    const sand = stepsIn(notes)[0]!
    expect(stepsIn(setStepDone(notes, sand.index, true))[0]).toMatchObject({ text: 'Sand', done: true })
  })

  it('ticking a step changes only that step', () => {
    const ticked = setStepDone(NOTES, 2, true)
    expect(stepsIn(ticked).map((st) => st.done)).toEqual([true, false, true])
    expect(stepsIn(setStepDone(ticked, 0, false)).map((st) => st.done)).toEqual([false, false, true])
    expect(ticked).toContain('<p>Before we start</p>')
  })

  it('a new step goes at the end of the last checklist, or starts one; what I type stays text', () => {
    expect(stepsIn(addStep(NOTES, 'Paint')).map((st) => st.text)).toEqual(['Buy paint', 'Tape the edges', 'Top edge', 'Paint'])
    const fresh = addStep('<p>Just notes</p>', '<b>Call</b> the shop')
    expect(stepsIn(fresh)).toEqual([{ text: '<b>Call</b> the shop', done: false, index: 0 }])
    expect(fresh).not.toContain('<b>')
  })

  it('Break it down takes only the steps not done yet', () => {
    expect(openSteps(NOTES)).toEqual(['Tape the edges', 'Top edge'])
  })
})

describe('SPEC §5 Tasks, Group Undated by tag', () => {
  const task = (id: string, status: TaskRow['status'] = 'open'): TaskRow => ({ id, title: id, due_date: null, status, source: 'manual', deleted_at: null })
  const tag = (id: string, name: string): TagRow => ({ id, name, deleted_at: null })
  const link = (taskId: string, tagId: string): ItemTagRow => ({ id: `${taskId}-${tagId}`, item_type: 'task', item_id: taskId, tag_id: tagId, deleted_at: null })

  it('open tasks by tag A to Z, No tag last, a task with two tags in both, crossed-off ones left out', () => {
    const tasks = [task('roof'), task('milk'), task('read'), task('old', 'done')]
    const groups = groupByTag(tasks, [link('roof', 'h'), link('roof', 'w'), link('milk', 'h'), link('old', 'h')], [tag('w', 'weekend'), tag('h', 'House')])
    expect(groups.map((g) => [g.tag?.name ?? null, g.tasks.map((t) => t.id)])).toEqual([
      ['House', ['roof', 'milk']],
      ['weekend', ['roof']],
      [null, ['read']],
    ])
  })
})
