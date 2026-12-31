// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { stepCount, stepsIn, withoutChecklists } from '@/tasks/steps'

const item = (text: string, done = false, nested = '') =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked=""' : ''}><span></span></label><div><p>${text}</p>${nested}</div></li>`
const list = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`
const NOTES = `<p>Before we start</p>${list(item('Buy paint', true), item('Tape the edges', false, list(item('Top edge'))))}`

describe('SPEC §5 Tasks, Sub-tasks, Break it down: the checklist in a task’s notes', () => {
  it('every checklist item is a step, nested ones too, each with its own words', () => {
    expect(stepsIn(NOTES)).toEqual([
      { text: 'Buy paint', done: true, index: 0 },
      { text: 'Tape the edges', done: false, index: 1 },
      { text: 'Top edge', done: false, index: 2 },
    ])
    expect(stepCount(NOTES)).toEqual({ done: 1, total: 3 })
    expect(stepCount('<p>No checklist</p>')).toBeNull()
  })

  it('an empty checklist line (a new one, or Enter at the end) is not a step', () => {
    expect(stepCount(list(item(''), item('Sand'), item('  ')))).toEqual({ done: 0, total: 1 })
  })

  it('taking the checklists out leaves the other notes, or nothing', () => {
    expect(withoutChecklists(NOTES)).toBe('<p>Before we start</p>')
    expect(withoutChecklists(list(item('Only this')))).toBeNull()
  })
})
