// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { live } from '@/sync/live'
import { MAX_SUBTASKS, subtasksOf } from '@/tasks/subtasks'

// SPEC §5 Tasks, Sub-tasks: the actions the pages and lists use, against the device store.
let uid: string
beforeEach(() => {
  setActivePinia(createPinia())
  uid = `u-${crypto.randomUUID()}`
})
afterEach(async () => {
  const brain = useBrainStore()
  const db = brain.db
  brain.stop()
  await db?.delete()
})

const item = (text: string, done = false) =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"><span></span></label><div><p>${text}</p></div></li>`
const checklist = (...texts: string[]) => `<ul data-type="taskList">${texts.map((t) => item(t)).join('')}</ul>`

async function parentWithSteps(titles: string[]) {
  const brain = useBrainStore()
  brain.start(uid, new FakeRemote())
  const parent = (await brain.addTask({ title: 'Paint the room', source: 'manual' }))!
  for (const t of titles) await brain.addStep(parent.id, t)
  const rows = async () => live(await brain.db!.tasks.toArray())
  return { brain, parent, rows, byTitle: async (t: string) => (await rows()).find((r) => r.title === t)! }
}

describe('SPEC §5 Tasks, Sub-tasks: completing and deleting a Parent Task takes its steps along', () => {
  it('completing it completes its open steps, flagged; reopening it reopens only those', async () => {
    const { brain, parent, byTitle } = await parentWithSteps(['Buy paint', 'Tape edges', 'Roll walls'])
    await brain.toggleTask(await byTitle('Buy paint')) // mine
    await brain.toggleTask((await brain.db!.tasks.get(parent.id))!)
    expect(await byTitle('Tape edges')).toMatchObject({ status: 'done', completed_with_parent: true })
    expect(await brain.db!.tasks.get(parent.id)).toMatchObject({ status: 'done' })

    await brain.toggleTask((await brain.db!.tasks.get(parent.id))!)
    expect(await byTitle('Tape edges')).toMatchObject({ status: 'open' })
    expect(await byTitle('Buy paint')).toMatchObject({ status: 'done' })
  })

  it('completing a step from a row read before an edit was saved keeps the edit (the step page saves, then completes)', async () => {
    const { brain, byTitle } = await parentWithSteps(['Buy paint'])
    const before = await byTitle('Buy paint')
    await brain.saveStep({ ...before, title: 'Buy blue paint' })
    await brain.toggleTask(before)
    expect(await byTitle('Buy blue paint')).toMatchObject({ status: 'done' })
  })

  it('completing the last open step leaves its parent open', async () => {
    const { brain, parent, byTitle } = await parentWithSteps(['Only step'])
    await brain.toggleTask(await byTitle('Only step'))
    expect(await brain.db!.tasks.get(parent.id)).toMatchObject({ status: 'open' })
  })

  it('deleting it deletes its steps, and Undo brings every one back', async () => {
    const { brain, parent, rows } = await parentWithSteps(['One', 'Two'])
    const undo = await brain.deleteTask(parent.id)
    expect(await rows()).toEqual([])
    await undo()
    expect((await rows()).map((r) => r.title).sort()).toEqual(['One', 'Paint the room', 'Two'])
  })

  it('cancelling it cancels its open steps', async () => {
    const { brain, parent, byTitle } = await parentWithSteps(['One'])
    await brain.cancelTaskWithSteps((await brain.db!.tasks.get(parent.id))!)
    expect(await byTitle('One')).toMatchObject({ status: 'cancelled' })
  })
})

describe('SPEC §5 Tasks, Sub-tasks: Add a step', () => {
  it('stops at 20 and says it is full', async () => {
    const { brain, parent } = await parentWithSteps(Array.from({ length: MAX_SUBTASKS }, (_, i) => `step ${i}`))
    expect(await brain.addStep(parent.id, 'one too many')).toBe('full')
  })
})

describe('SPEC §5 Tasks, Sub-tasks: Break it down', () => {
  it('turns the checklist into steps in order and takes it out of the notes', async () => {
    const brain = useBrainStore()
    brain.start(uid, new FakeRemote())
    const task = (await brain.addTask({ title: 'Paint', source: 'manual', notes: `<p>Plan</p>${checklist('Buy paint', 'Tape edges')}` }))!
    expect(await brain.breakItDown(task.id)).toBe(2)
    const rows = live(await brain.db!.tasks.toArray())
    expect(subtasksOf(task.id, rows).map((r) => r.title)).toEqual(['Buy paint', 'Tape edges'])
    expect((await brain.db!.tasks.get(task.id))?.notes).not.toContain('taskItem')
    expect(await brain.breakItDown(task.id)).toBe('has_steps')
  })
})

describe('SPEC §5 Tasks, Sub-tasks, Nobody loses a task: a routine Break it down once made stays a routine', () => {
  it('saving, running or completing around the old link changes no task or routine, and Break it down on the task leaves the routine alone', async () => {
    const brain = useBrainStore()
    brain.start(uid, new FakeRemote())
    const task = (await brain.addTask({ title: 'Paint the room', notes: checklist('Buy paint', 'Roll walls'), source: 'manual' }))!
    const routine = { ...brain.newRoutine(), title: 'Paint the room', task_id: task.id }
    await brain.saveRoutine(routine, [{ title: 'Buy paint' }, { title: 'Roll walls' }])
    const routineBefore = await brain.db!.routines.get(routine.id)
    const stepsBefore = live(await brain.db!.routine_steps.toArray()).map((s) => s.title).sort()

    expect(await brain.breakItDown(task.id)).toBe(2)
    await brain.toggleTask((await brain.db!.tasks.get(task.id))!)
    await brain.saveRoutine(routineBefore!, stepsBefore.map((title) => ({ title })))

    const routineAfter = await brain.db!.routines.get(routine.id)
    expect(routineAfter).toMatchObject({ title: 'Paint the room', task_id: task.id, deleted_at: null })
    expect(live(await brain.db!.routine_steps.toArray()).map((s) => s.title).sort()).toEqual(stepsBefore)
    // The task and its two new steps are all still there.
    expect(live(await brain.db!.tasks.toArray())).toHaveLength(3)
  })
})
