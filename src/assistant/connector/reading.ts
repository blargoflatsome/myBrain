// SPEC §10 Assistant connector, the reading tools: what I already have, worked out with the app's own rules so the
// assistant sees what My Brain shows me. Answers are small objects the assistant reads (ids included, for later
// changes); formatted notes become plain words.
import type { ConnectorDb } from '@/assistant/connector/db'
import type {
  EventInviteRow, EventRow, HabitLogRow, HabitPauseRow, HabitRow, InboxRow, ItemTagRow, PostItRow, QuestRow, RoutineRow,
  RoutineRunRow, RoutineStepRow, TaskRow, VaultBucketRow, VaultItemRow,
} from '@/sync/types'
import { plainText } from '@/journal/body'
import { blockedTasks, carryOverCount, isBlocked, overdueDays, priorityKey, tasksForDay, undatedTasks, unpaused, WARN_DAYS_DEFAULT } from '@/tasks/rules'
import { stepProgress, subtasksOf } from '@/tasks/subtasks'
import { dayStatus } from '@/habits/rules'
import { activeSteps, finishedOn, isAnytime, isScheduled as routineScheduled } from '@/routines/rules'
import { search, searchDocs } from '@/search/search'
import { yourDay } from '@/tv/screen/dashboard'
import { addDays, todayIn } from '@/time/days'

/** Who is asking and when: my user id, my time zone and the time now. */
export interface Asker {
  userId: string
  timeZone: string
  now: Date
}

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const words = (html: string | null | undefined, max = 300) => {
  const text = plainText(html ?? '')
  return text.length > max ? `${text.slice(0, max)}…` : text
}
const today = (a: Asker) => todayIn(a.timeZone, a.now)

/** "every day", "Mon, Wed every 2 weeks", "monthly on the 12th", or "any time" for a routine with no schedule. */
export function scheduleLine(row: { weekdays: number[] | null; week_interval?: number; monthly?: boolean; start_date: string }): string {
  if (row.monthly) return `monthly on day ${Number(row.start_date.slice(8, 10))}`
  if (!row.weekdays) return 'any time'
  const days = row.weekdays.length === 7 ? 'every day' : [...row.weekdays].sort().map((d) => WEEKDAY[d]).join(', ')
  return (row.week_interval ?? 1) === 2 ? `${days}, every 2 weeks` : days
}

// ---------- get_today ----------

export async function getToday(db: ConnectorDb, a: Asker) {
  const day = today(a)
  const [tasks, events, invites, habits, habitLogs, habitPauses, routines, routineRuns] = await Promise.all([
    db.rows<TaskRow>('tasks'),
    db.rows<EventRow>('events'),
    db.rows<EventInviteRow>('event_invites'),
    db.rows<HabitRow>('habits'),
    db.rows<HabitLogRow>('habit_logs', { since: { column: 'date', value: addDays(day, -1) } }),
    db.rows<HabitPauseRow>('habit_pauses'),
    db.rows<RoutineRow>('routines'),
    db.rows<RoutineRunRow>('routine_runs', { since: { column: 'date', value: day } }),
  ])
  const { rows, allDone } = yourDay({ tasks, events, invites, me: a.userId, habits, habitLogs, habitPauses, routines, routineRuns }, day, a.now, a.timeZone)
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  return {
    today: day,
    allDone,
    left: rows.map((r) => {
      const t = r.kind === 'task' ? taskById.get(r.id) : undefined
      const parent = t?.parent_id ? taskById.get(t.parent_id) : undefined
      return t ? { kind: r.kind, id: r.id, title: r.title, priority: priorityKey(t.priority), carriedOverDays: carryOverCount(t, day) || undefined, dueBy: t.due_by ?? undefined, overdueDays: overdueDays(t, day) || undefined, stepOf: parent?.title } : r
    }),
  }
}

// ---------- list_tasks ----------

export type TaskList = 'today' | 'upcoming' | 'undated' | 'blocked' | 'done'

export async function listTasks(db: ConnectorDb, a: Asker, list: TaskList) {
  const day = today(a)
  const all = await db.rows<TaskRow>('tasks')
  const picked =
    list === 'today' ? tasksForDay(all, day, day, a.timeZone)
    : list === 'undated' ? undatedTasks(all, day, a.timeZone)
    : list === 'blocked' ? blockedTasks(all)
    : list === 'upcoming' ? unpaused(all).filter((t) => t.status === 'open' && t.due_date && t.due_date > day).sort((x, y) => x.due_date!.localeCompare(y.due_date!))
    : all.filter((t) => t.status === 'done').sort((x, y) => (y.completed_at ?? '').localeCompare(x.completed_at ?? '')).slice(0, 50)
  const byId = new Map(all.map((t) => [t.id, t]))
  const inList = new Set(picked.map((t) => t.id))
  const entry = (t: TaskRow) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    date: t.due_date,
    priority: priorityKey(t.priority),
    reminderTime: t.reminder_time ?? undefined,
    dueBy: t.due_by ?? undefined,
    remindDaysBefore: t.due_by ? (t.due_by_warn_days ?? WARN_DAYS_DEFAULT) : undefined,
    overdueDays: overdueDays(t, day) || undefined,
    includeInQuests: t.include_in_quests || undefined,
    blockedSince: isBlocked(t) ? todayIn(a.timeZone, new Date(t.blocked_at!)) : undefined,
    blockedReason: (isBlocked(t) && t.blocked_reason) || undefined,
    carriedOverDays: (t.status === 'open' && carryOverCount(t, day)) || undefined,
    notes: words(t.notes) || undefined,
  })
  // A Parent Task shows its sub-tasks under it, in its own order (SPEC §10 Sub-tasks and routine editing). A scheduled
  // sub-task in a list whose Parent Task isn't there shows alone, naming its parent.
  return {
    today: day,
    tasks: picked
      .filter((t) => !t.parent_id || !inList.has(t.parent_id))
      .map((t) => {
        const progress = stepProgress(t.id, all)
        const parent = t.parent_id ? byId.get(t.parent_id) : undefined
        return {
          ...entry(t),
          parent: parent ? { id: parent.id, title: parent.title } : undefined,
          stepsDone: progress ? `${progress.done} of ${progress.total}` : undefined,
          steps: progress ? subtasksOf(t.id, all).map((s) => ({ ...entry(s), priority: undefined })) : undefined,
        }
      }),
  }
}

// ---------- list_habits ----------

export async function listHabits(db: ConnectorDb, a: Asker) {
  const day = today(a)
  const [habits, logs, pauses] = await Promise.all([
    db.rows<HabitRow>('habits'),
    db.rows<HabitLogRow>('habit_logs', { since: { column: 'date', value: addDays(day, -1) } }),
    db.rows<HabitPauseRow>('habit_pauses'),
  ])
  return {
    today: day,
    habits: habits.map((h) => ({
      id: h.id,
      title: h.title,
      schedule: scheduleLine(h),
      startDate: h.start_date,
      reminderTime: h.notify_time?.slice(0, 5) ?? undefined,
      timerMinutes: h.timer_minutes ?? undefined,
      priority: h.is_priority || undefined,
      today: dayStatus(h, day, logs, a.now, a.timeZone, pauses),
      streak: h.current_streak ?? 0,
      bestStreak: h.best_streak ?? 0,
      notes: words(h.notes) || undefined,
    })),
  }
}

// ---------- list_routines ----------

export async function listRoutines(db: ConnectorDb, a: Asker) {
  const day = today(a)
  const [routines, steps, habits, runs] = await Promise.all([
    db.rows<RoutineRow>('routines'),
    db.rows<RoutineStepRow>('routine_steps'),
    db.rows<HabitRow>('habits'),
    db.rows<RoutineRunRow>('routine_runs', { since: { column: 'date', value: day } }),
  ])
  const habitTitle = new Map(habits.map((h) => [h.id, h.title]))
  return {
    today: day,
    routines: routines.map((r) => ({
      id: r.id,
      title: r.title,
      schedule: scheduleLine(r),
      reminderTime: r.notify_time?.slice(0, 5) ?? undefined,
      scheduledToday: !isAnytime(r) && routineScheduled(r, day),
      finishedToday: finishedOn(runs, r.id, day),
      steps: activeSteps(steps, r.id).map((s) => ({ id: s.id, title: (s.habit_id && habitTitle.get(s.habit_id)) || s.title, habitId: s.habit_id ?? undefined })),
    })),
  }
}

// ---------- list_vault ----------

/** With no bucket: my buckets and how many items each holds. With one (by name, any case): its items. */
export async function listVault(db: ConnectorDb, bucket?: string) {
  const [buckets, items] = await Promise.all([db.rows<VaultBucketRow>('vault_buckets'), db.rows<VaultItemRow>('vault_items')])
  const ordered = [...buckets].sort((x, y) => Number(!!y.is_default) - Number(!!x.is_default) || x.position - y.position)
  if (!bucket?.trim()) {
    return { buckets: ordered.map((b) => ({ id: b.id, name: b.name, items: items.filter((i) => i.bucket_id === b.id).length, checklist: b.checkable || undefined, isDefault: b.is_default || undefined })) }
  }
  const wanted = bucket.trim().toLowerCase()
  const found = ordered.find((b) => b.name.toLowerCase() === wanted) ?? ordered.find((b) => b.name.toLowerCase().includes(wanted))
  if (!found) return { bucket: null, buckets: ordered.map((b) => b.name) }
  return {
    bucket: { id: found.id, name: found.name, checklist: found.checkable || undefined },
    items: items
      .filter((i) => i.bucket_id === found.id)
      .sort((x, y) => Number(!!x.checked) - Number(!!y.checked) || Number(!!y.important) - Number(!!x.important) || (x.created_at ?? '').localeCompare(y.created_at ?? ''))
      .map((i) => ({ id: i.id, title: i.title, checked: found.checkable ? !!i.checked : undefined, important: i.important || undefined, rating: i.rating ?? undefined, link: i.link || undefined, notes: words(i.notes) || undefined })),
  }
}

// ---------- list_quests ----------

export async function listQuests(db: ConnectorDb) {
  const quests = await db.rows<QuestRow>('quests')
  return {
    quests: quests.map((q) => ({ id: q.id, title: q.title, energy: q.energy_level ?? undefined, time: q.time_bucket ?? undefined, accepted: q.status === 'accepted' || undefined, details: words(q.details) || undefined })),
  }
}

// ---------- search ----------

const SEARCH_LIMIT = 25

/** Every word must match (like the app's search); Orphans and Post Its are searched too. The journal is left out. */
export async function searchAll(db: ConnectorDb, a: Asker, query: string) {
  const [tasks, vaultItems, buckets, quests, events, invites, habits, routines, itemTags, orphans, postIts] = await Promise.all([
    db.rows<TaskRow>('tasks'),
    db.rows<VaultItemRow>('vault_items'),
    db.rows<VaultBucketRow>('vault_buckets'),
    db.rows<QuestRow>('quests'),
    db.rows<EventRow>('events'),
    db.rows<EventInviteRow>('event_invites'),
    db.rows<HabitRow>('habits'),
    db.rows<RoutineRow>('routines'),
    db.rows<ItemTagRow>('item_tags'),
    db.rows<InboxRow>('inbox'),
    db.rows<PostItRow>('post_its'),
  ])
  const hits = search(searchDocs({ tasks, vaultItems, buckets, journal: [], quests, events, invites, me: a.userId, habits, routines, itemTags }), query)
  const folded = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (text: string) => folded.length > 0 && folded.every((w) => text.toLowerCase().includes(w))
  const results = [
    ...hits.map((d) => ({ kind: d.bucket ? 'vault_bucket' : d.type, id: d.id, title: d.title, date: d.date ?? undefined, bucket: d.bucket ? undefined : d.context, status: d.status, blocked: d.blocked || undefined })),
    ...orphans.filter((o) => matches(o.body)).map((o) => ({ kind: 'orphan', id: o.id, title: o.body.slice(0, 200) })),
    ...postIts.map((p) => ({ p, text: plainText(p.body) })).filter(({ text }) => matches(text)).map(({ p, text }) => ({ kind: 'post_it', id: p.id, title: text.slice(0, 200) })),
  ]
  return { query, total: results.length, results: results.slice(0, SEARCH_LIMIT) }
}
