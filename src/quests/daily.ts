// Daily Quest (SPEC §5 Dashboard): one pick a day from the Random Quest pool, saved so every device shows the same one.
import type { DailyQuestRow, QuestRow, TaskRow } from '@/sync/types'
import { pickFromDraw, tasksInDraw } from '@/quests/picker'
import { fixedId } from '@/sync/ids'
import { unpaused } from '@/tasks/rules'
import { todayIn } from '@/time/days'

/** The day's row has the same id on every device, so two devices making it write one row instead of two (SPEC §7). */
export const dailyQuestId = (userId: string, date: string): string => fixedId(userId, `${date.replaceAll('-', '')}da17`)

/** A pick from the Random Quest pool with no time or energy filter; null when the pool is empty. */
export function pickDaily(
  quests: QuestRow[],
  tasks: TaskRow[],
  date: string,
  userId: string,
  random: () => number = Math.random,
): Pick<DailyQuestRow, 'id' | 'date' | 'kind' | 'item_id'> | null {
  const choice = pickFromDraw(quests, tasksInDraw(tasks, date), {}, [], random)
  if (!choice) return null
  const task = choice.kind === 'task' ? tasks.find((t) => t.id === choice.id) : null
  return { id: dailyQuestId(userId, date), date, kind: choice.kind === 'quest' ? 'quest' : task?.parent_id ? 'sub_task' : 'task', item_id: choice.id }
}

export type DailyShown =
  | { state: 'open'; kind: 'quest'; quest: QuestRow }
  | { state: 'open'; kind: 'task' | 'sub_task'; task: TaskRow; parentTitle: string | null }
  /** Completed or deleted since it was picked (on another device, or by the Done here). */
  | { state: 'done'; title: string | null }
  /** A task blocked since it was picked (SPEC §5 Tasks, Blocked). */
  | { state: 'blocked'; title: string }

/**
 * What the widget shows for the day's pick. A quest is done once it was completed that day (it goes back in the list,
 * so its status can't say), or is deleted; a task or sub-task once it isn't open any more or is deleted. One that was
 * blocked since says so (SPEC §5 Tasks, Blocked).
 */
export function dailyShown(row: DailyQuestRow, quests: QuestRow[], tasks: TaskRow[], timeZone: string): DailyShown {
  if (row.kind === 'quest') {
    const quest = quests.find((q) => q.id === row.item_id && !q.deleted_at)
    if (!quest) return { state: 'done', title: quests.find((q) => q.id === row.item_id)?.title ?? null }
    if (quest.completed_at && todayIn(timeZone, new Date(quest.completed_at)) >= row.date) return { state: 'done', title: quest.title }
    return { state: 'open', kind: 'quest', quest }
  }
  const task = tasks.find((t) => t.id === row.item_id)
  if (!task || task.deleted_at || task.status !== 'open') return { state: 'done', title: task?.title ?? null }
  if (!unpaused(tasks).includes(task)) return { state: 'blocked', title: task.title }
  const parent = task.parent_id ? tasks.find((t) => t.id === task.parent_id) : null
  return { state: 'open', kind: task.parent_id ? 'sub_task' : 'task', task, parentTitle: parent?.title ?? task.parent_title ?? null }
}
