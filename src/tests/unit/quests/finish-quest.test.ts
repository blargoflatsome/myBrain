// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'

const NOW = new Date('2026-11-10T15:00:00Z')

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

describe('SPEC §5 Dashboard, Daily Quest: Done counts as a pick of the quest', () => {
  it('a screen copy from before the pick does not undo the pick when the quest is marked done', async () => {
    const brain = useBrainStore()
    await brain.saveQuest({ id: 'q1', user_id: '', title: 'Build a birdhouse', status: 'open', times_picked: 0, deleted_at: null })
    const shownOnScreen = (await brain.db!.quests.get('q1'))!
    await brain.pickQuest('q1', NOW)
    await brain.finishQuest(shownOnScreen, NOW)
    expect(await brain.db!.quests.get('q1')).toMatchObject({ times_picked: 1, status: 'open', completed_at: NOW.toISOString() })
  })
})
