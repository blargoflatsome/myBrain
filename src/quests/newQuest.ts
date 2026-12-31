// A new quest's row (SPEC §5 Random Quest), the same from every way in: the app's actions and the assistant
// connector (SPEC §10). Pure: no database.
import type { EnergyLevel, QuestRow, TimeBucket } from '@/sync/types'
import { clipTitle } from '@/lib/titles'
import { withoutHashTags } from '@/tags/rules'

/** Every new quest starts as Ugh and 30 min unless changed (SPEC §5 Random Quest). */
export const DEFAULT_QUEST_ENERGY: EnergyLevel = 'ugh'
export const DEFAULT_QUEST_TIME: TimeBucket = '30m'

/** A new quest as Capture, Orphans, the quest editor or an assistant gives it. */
export type QuestDraft = Partial<Pick<QuestRow, 'id' | 'details' | 'energy_level' | 'time_bucket'>> & {
  title: string
  /** Tag names from the editor, saved after the quest. */
  tags?: string[]
}

/** The row for a new quest. Null when it has no name. */
export function newQuest(draft: QuestDraft, userId: string, now = new Date()): QuestRow | null {
  const title = clipTitle(withoutHashTags(draft.title))
  if (!title) return null
  return {
    id: draft.id ?? crypto.randomUUID(),
    user_id: userId,
    title,
    details: draft.details?.trim() || null,
    energy_level: draft.energy_level ?? DEFAULT_QUEST_ENERGY,
    time_bucket: draft.time_bucket ?? DEFAULT_QUEST_TIME,
    status: 'open',
    times_picked: 0,
    created_at: now.toISOString(),
    deleted_at: null,
  }
}
