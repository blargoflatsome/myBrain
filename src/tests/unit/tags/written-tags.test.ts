import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { tagsOf } from '@/tags/rules'
import type { TaggedType } from '@/sync/types'
import { addStep, setStepDone, stepCount } from '@/tasks/steps'

const NOW = new Date('2026-11-12T12:00:00Z')

beforeEach(() => {
  setActivePinia(createPinia())
  useBrainStore().start(`u-${crypto.randomUUID()}`, new FakeRemote())
})

afterEach(async () => {
  const brain = useBrainStore()
  const db = brain.db
  brain.stop()
  await db?.delete()
})

async function tagNames(type: TaggedType, id: string) {
  const db = useBrainStore().db!
  return tagsOf(await db.item_tags.toArray(), await db.tags.toArray(), type, id).map((t) => t.name).sort()
}

describe('SPEC §5 Global search and tags, #tags as I write', () => {
  it('a new bucket: #words leave its name and become my tags on it (SPEC §5 Bucket tags)', async () => {
    const bucket = await useBrainStore().createBucket('Books to read #reading #fun')
    expect(bucket.name).toBe('Books to read')
    expect(await tagNames('vault_bucket', bucket.id)).toEqual(['fun', 'reading'])
  })

  it('a task: #words in the title leave it and become tags; #words in the notes stay and become tags', async () => {
    const brain = useBrainStore()
    const task = await brain.addTask({ title: 'Fix the roof #house', notes: '<p>Ask about the #gutters too</p>', source: 'capture' }, NOW)
    expect(task).toMatchObject({ title: 'Fix the roof', notes: '<p>Ask about the #gutters too</p>' })
    expect(await tagNames('task', task!.id)).toEqual(['gutters', 'house'])
  })

  it('saving adds written tags to the editor’s tags, or, with no tag field, to the ones the task has; it never takes any off', async () => {
    const brain = useBrainStore()
    const task = (await brain.addTask({ title: 'Paint', source: 'manual', tags: ['chores'] }, NOW))!
    await brain.saveTask({ ...task, title: 'Paint the fence #garden' })
    expect(await tagNames('task', task.id)).toEqual(['chores', 'garden'])
    await brain.saveTask({ ...task, title: 'Paint the fence #weekend' }, ['garden'])
    expect(await tagNames('task', task.id)).toEqual(['garden', 'weekend'])
    expect((await brain.db!.tasks.get(task.id))!.title).toBe('Paint the fence')
  })

  it('crossing off or moving a task never brings back a tag I deleted, though its notes still say #word', async () => {
    const brain = useBrainStore()
    const task = (await brain.addTask({ title: 'Clean gutters', notes: '<p>see #house</p>', source: 'manual' }, NOW))!
    await brain.saveTask(task, []) // the tag taken off in the editor, notes unchanged
    expect(await tagNames('task', task.id)).toEqual([])
    await brain.saveTask({ ...(await brain.db!.tasks.get(task.id))!, status: 'done' })
    expect(await tagNames('task', task.id)).toEqual([])
  })

  it('a habit and a routine take #tags from their title', async () => {
    const brain = useBrainStore()
    const habit = (await brain.addHabit({ title: 'Stretch #health' }, NOW))!
    expect(habit.title).toBe('Stretch')
    expect(await tagNames('habit', habit.id)).toEqual(['health'])
    const routine = { ...brain.newRoutine(), title: 'Morning #home' }
    await brain.saveRoutine(routine, [{ title: 'Coffee' }])
    expect((await brain.db!.routines.get(routine.id))!.title).toBe('Morning')
    expect(await tagNames('routine', routine.id)).toEqual(['home'])
  })

  it('a habit takes #tags from its notes, when added and when its notes are edited (SPEC §5 Habits notes)', async () => {
    const brain = useBrainStore()
    const habit = (await brain.addHabit({ title: 'Stretch', notes: '<p>after #work</p>' }, NOW))!
    expect(await tagNames('habit', habit.id)).toEqual(['work'])
    await brain.saveHabit({ ...habit, notes: '<p>after #work and #gym</p>' }, undefined, NOW)
    expect(await tagNames('habit', habit.id)).toEqual(['gym', 'work'])
  })
})

describe('SPEC §5 Tasks, Steps: ticking and adding steps from the list', () => {
  it('each change builds on the notes as saved, so two quick ticks both stay', async () => {
    const brain = useBrainStore()
    const notes = addStep(addStep('', 'Buy paint'), 'Sand the fence')
    const task = (await brain.addTask({ title: 'Paint', notes, source: 'manual' }, NOW))!
    // Both taps made from the same drawn row, before it shows the first.
    await Promise.all([brain.saveTaskNotes(task.id, (n) => setStepDone(n, 0, true)), brain.saveTaskNotes(task.id, (n) => setStepDone(n, 1, true))])
    expect(stepCount((await brain.db!.tasks.get(task.id))!.notes)).toEqual({ done: 2, total: 2 })
  })

  it('a #word in a step added from the list becomes a tag', async () => {
    const brain = useBrainStore()
    const task = (await brain.addTask({ title: 'Plumbing', source: 'manual' }, NOW))!
    await brain.saveTaskNotes(task.id, (n) => addStep(n, 'Call the plumber #house'))
    expect(await tagNames('task', task.id)).toEqual(['house'])
  })
})
