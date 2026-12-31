// SPEC §5 Dashboard "Up next": one suggestion at a time of what to do now, in a fixed order of what matters most.
// Pure rules: the Dashboard reads the rows, this decides; the card steps through them with Prev and Next.
import type { ItemLink } from '@/router/links'
import type { DayData } from '@/journal/stats'
import type { EventInviteRow, EventRow, InboxRow, JournalEntryRow, TaskRow } from '@/sync/types'
import { dayStatus, deadline, isScheduled as habitScheduled, streaks } from '@/habits/rules'
import { finishedOn, isAnytime, isScheduled as routineScheduled, runsOn } from '@/routines/rules'
import { remindsOn } from '@/reminders/priority'
import { myPlace, occursOn } from '@/events/rules'
import { carryOverCount, tasksForDay } from '@/tasks/rules'
import { parentTitle } from '@/tasks/subtasks'
import { wroteIn } from '@/journal/body'
import { addDays, todayIn, zonedTime } from '@/time/days'
import { live } from '@/sync/live'

/** "Soon" for habits and events (SPEC §5 Dashboard). */
export const SOON_MS = 2 * 60 * 60_000
/** A habit on a run this long gets the "keep it going" wording. */
export const KEEP_GOING_DAYS = 3
/** A task carried over this many times asks "Still want this?". */
export const STUCK_TIMES = 3
/** When the journal suggestion starts without a journal reminder time. */
export const JOURNAL_TIME = '19:00'

export type Suggestion =
  | { key: string; kind: 'priority_habit'; id: string; title: string }
  | { key: string; kind: 'priority_task'; id: string; title: string; date: string; parent?: string }
  | { key: string; kind: 'habit'; id: string; title: string; by: number; streak: number }
  | { key: string; kind: 'routine'; id: string; title: string; started: boolean }
  | { key: string; kind: 'event'; id: string; title: string; date: string; time: string }
  | { key: string; kind: 'stuck_task'; id: string; title: string; times: number; parent?: string }
  | { key: string; kind: 'task'; id: string; title: string; parent?: string }
  | { key: string; kind: 'orphans'; count: number }
  | { key: string; kind: 'journal' }

/** What Up next decides from: my rows, with Orphans and the journal only as facts (the TV reads no more, SPEC §9). */
export interface UpNextFacts extends Pick<DayData, 'tasks' | 'habits' | 'habitLogs' | 'habitPauses' | 'routines' | 'routineRuns'> {
  events: EventRow[]
  invites: EventInviteRow[]
  me: string | null
  /** How many Orphans are waiting. */
  orphans: number
  /** Whether I've written in today's journal. */
  wroteToday: boolean
}

export interface UpNextData extends DayData {
  events: EventRow[]
  invites: EventInviteRow[]
  inbox: InboxRow[]
  journal: JournalEntryRow[]
  me: string | null
}

/** Whether I've written in a day's journal entry (an entry the app wrote for a missed day doesn't count). */
export function wroteOn(journal: JournalEntryRow[], day: string): boolean {
  return live(journal).some((e) => e.date === day && !e.auto && wroteIn(e))
}

/**
 * Everything worth doing now, in Up next's order (SPEC §5 Dashboard). An empty list means nothing is left
 * ("Past you cleared the decks."). `journalTime` is my journal reminder time, if I set one.
 */
export function upNext(data: UpNextData, now: Date, timeZone: string, journalTime: string | null = null): Suggestion[] {
  const facts = { ...data, orphans: live(data.inbox).length, wroteToday: wroteOn(data.journal, todayIn(timeZone, now)) }
  return upNextFrom(facts, now, timeZone, journalTime)
}

/** Up next from the facts alone (SPEC §5 Dashboard); the TV's night screen uses it with what `tv_snapshot` returns. */
export function upNextFrom(data: UpNextFacts, now: Date, timeZone: string, journalTime: string | null = null): Suggestion[] {
  const today = todayIn(timeZone, now)
  const at = now.getTime()
  const pauses = live(data.habitPauses ?? [])
  const out: Suggestion[] = []
  // SPEC §5 Tasks, Sub-tasks: a scheduled sub-task shows its Parent Task's name beneath its title.
  const parentOfRow = (t: TaskRow) => {
    const parent = parentTitle(t, data.tasks as TaskRow[])
    return parent ? { parent } : {}
  }

  // 1. Priority habits and High tasks with a reminder, due today (or carried over), earliest reminder first,
  //    once their reminder is less than 2 hours away; ones set for much later wait until after today's tasks.
  //    A priority habit with no reminder time, or a task whose deadline is today, is due any time today, so it always leads.
  const priority: { when: number; anytime?: boolean; s: Suggestion }[] = []
  const openHabits = live(data.habits).filter((h) => habitScheduled(h, today) && dayStatus(h, today, data.habitLogs, now, timeZone, pauses) === 'open')
  for (const h of openHabits.filter((h) => h.is_priority)) {
    priority.push({ when: h.notify_time ? zonedTime(today, h.notify_time, timeZone) : deadline(h, today, timeZone), anytime: !h.notify_time, s: { key: `habit:${h.id}`, kind: 'priority_habit', id: h.id, title: h.title } })
  }
  const reminded = new Set<string>()
  for (const t of (data.tasks as TaskRow[]).filter((t) => remindsOn(t, today))) {
    reminded.add(t.id)
    priority.push({ when: zonedTime(today, t.reminder_time, timeZone), s: { key: `task:${t.id}`, kind: 'priority_task', id: t.id, title: t.title, date: today, ...parentOfRow(t) } })
  }
  for (const t of (data.tasks as TaskRow[]).filter((t) => !t.deleted_at && t.status === 'open' && t.due_by === today && !reminded.has(t.id))) {
    reminded.add(t.id)
    priority.push({ when: zonedTime(addDays(today, 1), '00:00', timeZone), anytime: true, s: { key: `task:${t.id}`, kind: 'priority_task', id: t.id, title: t.title, date: today, ...parentOfRow(t) } })
  }
  priority.sort((a, b) => a.when - b.when)
  const leads = (p: (typeof priority)[number]) => p.anytime || p.when - at <= SOON_MS
  const later = priority.filter((p) => !leads(p)).map((p) => p.s)
  out.push(...priority.filter(leads).map((p) => p.s))

  // 2. Habits due in the next 2 hours, soonest first; a run of 3+ days gets "keep it going".
  out.push(
    ...openHabits
      .filter((h) => !h.is_priority)
      .map((h) => ({ h, by: deadline(h, today, timeZone) }))
      .filter(({ by }) => by - at <= SOON_MS)
      .sort((a, b) => a.by - b.by)
      .map(({ h, by }) => ({ key: `habit:${h.id}`, kind: 'habit' as const, id: h.id, title: h.title, by, streak: streaks(h, data.habitLogs.filter((l) => l.habit_id === h.id), now, timeZone, pauses).current })),
  )

  // 3. Routines scheduled today, not finished, once their reminder time has passed.
  for (const r of live(data.routines)) {
    if (isAnytime(r) || !routineScheduled(r, today)) continue
    if (r.notify_time && at < zonedTime(today, r.notify_time, timeZone)) continue
    if (finishedOn(data.routineRuns, r.id, today)) continue
    out.push({ key: `routine:${r.id}`, kind: 'routine', id: r.id, title: r.title, started: runsOn(data.routineRuns, r.id, today).length > 0 })
  }

  // 4. Events starting in the next 2 hours: mine, or ones I said Yes to.
  const going = (e: EventRow) => ['mine', 'yes'].includes(myPlace(e, data.invites, data.me) ?? '')
  const events = live(data.events)
    .filter((e) => !e.cancelled_at && e.start_time && going(e) && occursOn(e, today))
    .map((e) => ({ e, start: zonedTime(today, e.start_time!, timeZone) }))
    .filter(({ start }) => start > at && start - at <= SOON_MS)
    .sort((a, b) => a.start - b.start)
  out.push(...events.map(({ e }) => ({ key: `event:${e.id}`, kind: 'event' as const, id: e.id, title: e.title, date: today, time: e.start_time!.slice(0, 5) })))

  // 5 and 6. Today's open tasks in the Tasks page order; ones carried over 3+ times first, asking "Still want this?".
  const open = tasksForDay(data.tasks as TaskRow[], today, today, timeZone).filter((t) => t.status === 'open' && !reminded.has(t.id))
  const stuck = open.filter((t) => carryOverCount(t, today) >= STUCK_TIMES)
  out.push(...stuck.map((t) => ({ key: `task:${t.id}`, kind: 'stuck_task' as const, id: t.id, title: t.title, times: carryOverCount(t, today), ...parentOfRow(t) })))
  out.push(...open.filter((t) => !stuck.includes(t)).map((t) => ({ key: `task:${t.id}`, kind: 'task' as const, id: t.id, title: t.title, ...parentOfRow(t) })))

  // Priority items whose reminder is still more than 2 hours away.
  out.push(...later)

  // 7. Orphans waiting to be sorted.
  if (data.orphans) out.push({ key: 'orphans', kind: 'orphans', count: data.orphans })

  // 8. Tonight's journal, from my journal reminder time (or 7 pm), if I haven't written today.
  if (!data.wroteToday && at >= zonedTime(today, (journalTime ?? JOURNAL_TIME).slice(0, 5), timeZone)) out.push({ key: 'journal', kind: 'journal' })

  return out
}

/** What tapping a suggestion's title opens: its editor (SPEC §5 Dashboard). Orphans and the journal have none. */
export function suggestionLink(s: Suggestion | null): ItemLink | null {
  switch (s?.kind) {
    case 'priority_habit':
    case 'habit':
      return { kind: 'habit', id: s.id }
    case 'priority_task':
    case 'stuck_task':
    case 'task':
      return { kind: 'task', id: s.id }
    case 'routine':
      return { kind: 'routine', id: s.id }
    case 'event':
      return { kind: 'event', id: s.id, date: s.date }
    default:
      return null
  }
}
