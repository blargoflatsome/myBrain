// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { closeBrain } from '@/tests/support/closeBrain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { tagsOf } from '@/tags/rules'
import type { TaggedType } from '@/sync/types'

const NOW = new Date('2026-11-12T12:00:00Z')

beforeEach(() => {
  setActivePinia(createPinia())
  useBrainStore().start(`u-${crypto.randomUUID()}`, new FakeRemote())
})

afterEach(async () => {
  await closeBrain()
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

  it('a quest: #words in its title leave it and become tags, and ones in its details stay and become tags (SPEC §5 Random Quest, Tags)', async () => {
    const brain = useBrainStore()
    const quest = (await brain.addQuest({ title: 'Build a birdhouse #garden', details: '<p>ask the #neighbours</p>' }, NOW))!
    expect(quest).toMatchObject({ title: 'Build a birdhouse', details: '<p>ask the #neighbours</p>' })
    expect(await tagNames('quest', quest.id)).toEqual(['garden', 'neighbours'])
    // A tag taken off in the editor stays off, though the details still say #neighbours.
    await brain.saveQuest(quest, ['garden'])
    expect(await tagNames('quest', quest.id)).toEqual(['garden'])
  })

  it('a quest named with a #word before quests took tags: the word becomes a tag when it leaves the title, never lost', async () => {
    const brain = useBrainStore()
    const quest = (await brain.addQuest({ title: 'Paint' }, NOW))!
    await brain.db!.quests.put({ ...quest, title: 'Paint #art' })
    await brain.saveQuest({ ...quest, title: 'Paint #art' }, [])
    expect((await brain.db!.quests.get(quest.id))!.title).toBe('Paint')
    expect(await tagNames('quest', quest.id)).toEqual(['art'])
  })

  it('a habit takes #tags from its notes, when added and when its notes are edited (SPEC §5 Habits notes)', async () => {
    const brain = useBrainStore()
    const habit = (await brain.addHabit({ title: 'Stretch', notes: '<p>after #work</p>' }, NOW))!
    expect(await tagNames('habit', habit.id)).toEqual(['work'])
    await brain.saveHabit({ ...habit, notes: '<p>after #work and #gym</p>' }, undefined, NOW)
    expect(await tagNames('habit', habit.id)).toEqual(['gym', 'work'])
  })
})
