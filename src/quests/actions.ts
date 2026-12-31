// Writing quests and marking them done (SPEC §5 Random Quest).
import type { QuestRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { acceptQuest as accepted, finishQuest as finished, markPicked } from '@/quests/picker'
import { clipTitle } from '@/lib/titles'
import { DEFAULT_QUEST_ENERGY, DEFAULT_QUEST_TIME, newQuest, type QuestDraft } from '@/quests/newQuest'
import { deviceTimeZone, todayIn } from '@/time/days'
import { achieved } from '@/celebrate/bus'
import { saveWrittenTags } from '@/tags/actions'
import { withoutHashTags, writtenTags } from '@/tags/rules'
import { dailyQuestId, pickDaily } from '@/quests/daily'

export { DEFAULT_QUEST_ENERGY, DEFAULT_QUEST_TIME, type QuestDraft } from '@/quests/newQuest'

/** What + New quest opens the editor with: no name yet, and the defaults. */
export function blankQuest(): QuestRow {
  return { id: crypto.randomUUID(), user_id: '', title: '', details: null, energy_level: DEFAULT_QUEST_ENERGY, time_bucket: DEFAULT_QUEST_TIME, status: 'open', times_picked: 0, deleted_at: null }
}

export function questActions({ ready }: ActionContext) {
  /** Add a quest. Returns null when it has no name. */
  async function addQuest(draft: QuestDraft, now = new Date()) {
    const { engine: e, uid } = ready()
    const row = newQuest(draft, uid, now)
    if (!row) return null
    const saved = await e.save('quests', row)
    await saveWrittenTags(ready, 'quest', saved.id, writtenTags(draft.title, draft.details), draft.tags)
    return saved
  }

  /** Save a quest as edited. With `tags`, those too. */
  async function saveQuest(row: QuestRow, tags?: string[]) {
    const { engine: e, uid, local } = ready()
    const before = await local.quests.get(row.id)
    const title = clipTitle(withoutHashTags(row.title))
    const saved = await e.save('quests', { ...row, title, user_id: uid })
    // Only words written in this save count, so it never brings back a tag I deleted. A title that still held a #word
    // (saved before quests took tags) counts too: the word leaves the title now, so it has to become a tag.
    const rewritten = !before || before.title !== row.title || row.title !== title || (before.details ?? '') !== (row.details ?? '')
    await saveWrittenTags(ready, 'quest', saved.id, rewritten ? writtenTags(row.title, row.details) : [], tags)
    return saved
  }

  /** Change the quest as it is now on this device (not a copy a screen kept), if it's still there. */
  async function change(id: string, how: (q: QuestRow) => QuestRow) {
    const quest = await getRow(ready().local, 'quests', id)
    return quest ? ready().engine.save('quests', how(quest)) : null
  }
  /** It was picked (rolled, or chosen myself): counted, so the last few picked are skipped next time. */
  const pickQuest = (id: string, now = new Date()) => change(id, (q) => markPicked(q, now))
  /** I'm doing it: it moves to In progress. */
  const acceptQuest = (id: string) => change(id, accepted)

  /** Delete a quest. Returns its Undo (SPEC §2). */
  const deleteQuest = (id: string) => removeWithUndo(ready, 'quests', [id])

  /** Mark a quest done: it goes back to the list, and the completion is logged for stats. Returns the log's id. */
  async function finishQuest(quest: QuestRow, now = new Date(), timeZone = deviceTimeZone()) {
    const { engine: e, uid } = ready()
    const logId = crypto.randomUUID()
    await e.save('quest_logs', { id: logId, user_id: uid, quest_id: quest.id, date: todayIn(timeZone, now), completed_at: now.toISOString(), deleted_at: null })
    // The row as it is now, not the screen's copy: a pick saved just before (Daily Quest's Done) must stay counted.
    await change(quest.id, (q) => finished(q, now))
    achieved({ kind: 'quest', energy: quest.energy_level ?? null })
    return logId
  }

  /** Undo marking a quest done: the quest goes back as it was and its completion is taken off the log. */
  async function unfinishQuest(before: QuestRow, logId: string) {
    const { engine: e } = ready()
    await e.remove('quest_logs', logId)
    await e.save('quests', before)
  }

  /**
   * Make the day's Daily Quest pick the first time a device needs it (SPEC §5 Dashboard; no server job). Waits until this
   * device has downloaded the day's rows, so it never writes over a pick another device already made; does nothing when
   * the day has one or the pool is empty.
   */
  async function ensureDailyQuest(date: string, random: () => number = Math.random) {
    const { engine: e, uid, local } = ready()
    for (const table of ['daily_quests', 'quests', 'tasks']) if (!(await local.meta.get(`downloaded:${table}`))) return null
    const id = dailyQuestId(uid, date)
    const existing = await getRow(local, 'daily_quests', id)
    if (existing && !existing.deleted_at) return existing
    const pick = pickDaily((await local.quests.toArray()).filter((q) => !q.deleted_at), (await local.tasks.toArray()).filter((t) => !t.deleted_at), date, uid, random)
    return pick ? e.save('daily_quests', { ...pick, user_id: uid, deleted_at: null }) : null
  }

  return { addQuest, saveQuest, ensureDailyQuest, pickQuest, acceptQuest, deleteQuest, finishQuest, unfinishQuest }
}
