import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { tagsOf } from '@/tags/rules'
import type { TaggedType } from '@/sync/types'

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
})
