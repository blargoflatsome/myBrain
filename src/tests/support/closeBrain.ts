import { useBrainStore } from '@/stores/brain'

/** Stops the device store a unit test started and deletes its database, so the next test starts on a fresh device. */
export async function closeBrain() {
  const brain = useBrainStore()
  const db = brain.db
  brain.stop()
  await db?.delete()
}
