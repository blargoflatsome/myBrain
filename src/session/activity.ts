// SPEC §4 Keeping the database small, Inactive accounts: any use of the app keeps my account. This device tells the
// server at most once an hour; offline or failing, it skips quietly (housekeeping, nothing to say).
import { serverCall } from '@/server/server'
import { readJson, writeJson } from '@/ui/storage'

const KEY = 'my-brain-noted-active'
/** How often this device tells the server I used the app. */
export const NOTE_ACTIVE_EVERY_MS = 60 * 60 * 1000

/** Tell the server I'm using My Brain, unless this device already did within the hour. */
export async function noteActive(userId: string): Promise<void> {
  const now = Date.now()
  const last = readJson<{ user: string; at: number }>(KEY)
  if (last?.user === userId && last.at <= now && now - last.at < NOTE_ACTIVE_EVERY_MS) return
  try {
    await serverCall('note_active')
    writeJson(KEY, { user: userId, at: now })
  } catch {
    // Offline or the server failed: the next start or comeback tries again.
  }
}
