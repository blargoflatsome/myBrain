// Event rules (SPEC §5 Calendar and reminders): repeats, occurrences in a date range, and what the calendar shows.
import { unpaused } from '@/tasks/rules'
import { parentTitle } from '@/tasks/subtasks'
import type { EventInviteRow, EventRepeat, EventRow, InviteResponse, TaskRow } from '@/sync/types'
import { addDays, clockIn, daysBetween, deviceTimeZone, weekdayOf } from '@/time/days'

export const REPEATS: EventRepeat[] = ['never', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly']
/** Reminder choices, in minutes before the start (null = none). All-day events count from 9:00 am. */
export const REMINDERS: (number | null)[] = [null, 0, 5, 10, 15, 30, 60, 1440]

const day = (date: string) => Number(date.slice(8, 10))
const month = (date: string) => Number(date.slice(5, 7))

/** Whether an event happens on a date. Monthly events skip months without that day (same rule as the server). */
export function occursOn(event: Pick<EventRow, 'start_date' | 'repeat' | 'repeat_until'>, date: string): boolean {
  if (date < event.start_date) return false
  if (event.repeat !== 'never' && event.repeat_until && date > event.repeat_until) return false
  switch (event.repeat) {
    case 'never':
      return date === event.start_date
    case 'daily':
      return true
    case 'weekdays': {
      const w = weekdayOf(date)
      return w >= 1 && w <= 5
    }
    case 'weekly':
      return weekdayOf(date) === weekdayOf(event.start_date)
    case 'biweekly':
      return weekdayOf(date) === weekdayOf(event.start_date) && daysBetween(event.start_date, date) % 14 === 0
    case 'monthly':
      return day(date) === day(event.start_date)
    case 'yearly':
      return day(date) === day(event.start_date) && month(date) === month(event.start_date)
  }
}

/** The dates an event starts on between two dates (inclusive). A multi-day event that began earlier is included. */
export function occurrences(event: EventRow, from: string, to: string): string[] {
  const length = daysBetween(event.start_date, event.end_date)
  const dates: string[] = []
  for (let d = addDays(from, -length); d <= to; d = addDays(d, 1)) if (occursOn(event, d)) dates.push(d)
  return dates
}

export interface CalendarItem {
  id: string
  title: string
  start: string
  end?: string
  allDay: boolean
  /** CSS classes, space separated (FullCalendar 7's className). */
  className: string
  /** Whether I can pick it up and drag it (SPEC §5 Calendar, Dragging). */
  startEditable: boolean
  extendedProps: { kind: 'task' | 'event'; itemId: string; date: string; /** A scheduled sub-task's Parent Task (SPEC §5 Tasks, Sub-tasks). */ parent?: string }
}

const hhmm = (time: string) => time.slice(0, 5)

/** My place in an event: mine, or my answer to someone else's invitation. */
export type MyPlace = 'mine' | InviteResponse

/**
 * My place in an event (SPEC §5 Shared events). Someone else's event is mine only through my invite; with no invite
 * (or a deleted one) it isn't mine at all, so it's null.
 */
export function myPlace(event: Pick<EventRow, 'id' | 'user_id'>, invites: readonly EventInviteRow[], me: string | null | undefined): MyPlace | null {
  if (!me || !event.user_id || event.user_id === me) return 'mine'
  return invites.find((i) => i.event_id === event.id && !i.deleted_at)?.response ?? null
}

/** Whether an invitee still counts for change and cancel notices: not after No or dropping out (SPEC §5, GLOSSARY Answer). */
export function stillCounts(response: InviteResponse): boolean {
  return response !== 'no' && response !== 'dropped'
}

/** Whether an event shows on my side of the app: a No or dropping out removes it everywhere (SPEC §5 Shared events). */
export function shownToMe(event: Pick<EventRow, 'id' | 'user_id' | 'deleted_at'>, invites: readonly EventInviteRow[], me: string | null | undefined): boolean {
  if (event.deleted_at) return false
  const place = myPlace(event, invites, me)
  return place === 'mine' || (!!place && stillCounts(place))
}

/** Everything the calendar shows between two dates: dated tasks (completed ones unless hidden) and my events (SPEC §5 Calendar). */
export function calendarItems(
  data: { tasks: TaskRow[]; events: EventRow[]; invites?: EventInviteRow[]; me?: string | null },
  from: string,
  to: string,
  hideDone = false,
): CalendarItem[] {
  const items: CalendarItem[] = []
  for (const t of unpaused(data.tasks)) {
    if (t.deleted_at || t.status === 'cancelled' || (hideDone && t.status === 'done') || !t.due_date || t.due_date < from || t.due_date > to) continue
    const priority = ['low', 'low', 'medium', 'high'][t.priority ?? 1] ?? 'low'
    items.push({
      id: `task:${t.id}`,
      // Priority shows as a mark as well as a colour: ‼ High, ! Medium.
      title: `${priority === 'high' ? '‼ ' : priority === 'medium' ? '! ' : ''}${t.title}`,
      start: t.due_date,
      allDay: true,
      className: ['cal-task', `cal-${priority}`, ...(t.status === 'done' ? ['cal-done'] : [])].join(' '),
      startEditable: t.status === 'open',
      extendedProps: { kind: 'task', itemId: t.id, date: t.due_date, ...(t.parent_id ? { parent: parentTitle(t, data.tasks) ?? undefined } : {}) },
    })
  }
  for (const e of data.events) {
    // Invited events (SPEC §5): dashed until answered, faded for Maybe, gone after No or dropping out.
    if (!shownToMe(e, data.invites ?? [], data.me)) continue
    const place = myPlace(e, data.invites ?? [], data.me)
    const style = [
      'cal-event',
      ...(e.cancelled_at ? ['cal-cancelled'] : []),
      ...(place === 'pending' ? ['cal-pending'] : []),
      ...(place === 'maybe' ? ['cal-maybe'] : []),
    ].join(' ')
    const startEditable = place === 'mine' && !e.cancelled_at
    const length = daysBetween(e.start_date, e.end_date)
    for (const d of occurrences(e, from, to)) {
      const endDate = addDays(d, length)
      items.push(
        e.start_time && e.end_time
          ? {
            id: `event:${e.id}:${d}`,
            title: place === 'maybe' ? `? ${e.title}` : e.title,
            start: `${d}T${hhmm(e.start_time)}`,
            end: `${endDate}T${hhmm(e.end_time)}`,
            allDay: false,
            className: style,
            startEditable,
            extendedProps: { kind: 'event', itemId: e.id, date: d },
          }
          : {
            id: `event:${e.id}:${d}`,
            title: place === 'maybe' ? `? ${e.title}` : e.title,
            start: d,
            end: addDays(endDate, 1),
            allDay: true,
            className: style,
            startEditable,
            extendedProps: { kind: 'event', itemId: e.id, date: d },
          },
      )
    }
  }
  return items
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** The event starting on another day (and time, for a timed one), lasting as long as before. */
export function movedEvent(event: EventRow, date: string, time: string | null): EventRow {
  const days = daysBetween(event.start_date, event.end_date)
  const sameTimes = { ...event, start_date: date, end_date: addDays(date, days) }
  if (!time || !event.start_time || !event.end_time || hhmm(event.start_time) === time) return sameTimes
  const end = minutesOf(time) + days * 1440 + minutesOf(event.end_time) - minutesOf(event.start_time)
  const two = (n: number) => String(n).padStart(2, '0')
  return { ...sameTimes, start_time: time, end_date: addDays(date, Math.floor(end / 1440)), end_time: `${two(Math.floor((end % 1440) / 60))}:${two(end % 60)}` }
}

/** When a repeating event ends once it starts on another day: its end moves along by as many days. */
export function movedUntil(event: Pick<EventRow, 'start_date' | 'repeat_until'>, start: string): string | null {
  return event.repeat_until ? addDays(event.repeat_until, daysBetween(event.start_date, start)) : null
}

/**
 * Move one of a repeating event's days, and every one after it (SPEC §5 Calendar, Dragging): `ends` is the series up to
 * the day before `day`, and `next` a new one from where it lands. With none before `day`, `ends` is null and `next` is
 * the same event, moved.
 */
export function movedSeries(event: EventRow, day: string, to: { date: string; time: string | null }, newId: string): { ends: EventRow | null; next: EventRow } {
  const length = daysBetween(event.start_date, event.end_date)
  const next = {
    ...movedEvent({ ...event, start_date: day, end_date: addDays(day, length) }, to.date, to.time),
    repeat_until: event.repeat_until ? addDays(event.repeat_until, daysBetween(day, to.date)) : null,
  }
  const last = addDays(day, -1)
  if (!occurrences(event, event.start_date, last).some((d) => d < day)) return { ends: null, next }
  return { ends: { ...event, repeat_until: last }, next: { ...next, id: newId, created_at: undefined, updated_at: undefined } }
}

/** The next whole hour from now ("14:00" at 1:20 pm), for a new event's start; 23:00 at the latest. */
export function nextWholeHour(now: Date = new Date()): string {
  return `${String(Math.min(Number(clockIn(now.getTime(), deviceTimeZone()).slice(0, 2)) + 1, 23)).padStart(2, '0')}:00`
}

/** A new event: one hour from the chosen time (or the next whole hour), or all day when a day is chosen. */
export function newEvent(userId: string, date: string, time: string | null, id: string = crypto.randomUUID()): EventRow {
  if (!time) {
    return { id, user_id: userId, title: '', notes: null, start_date: date, start_time: null, end_date: date, end_time: null, repeat: 'never', reminder_minutes: null, deleted_at: null }
  }
  const [h, m] = time.split(':').map(Number)
  const endHour = Math.min(h! + 1, 23)
  const end = `${String(endHour).padStart(2, '0')}:${h! + 1 > 23 ? '59' : String(m).padStart(2, '0')}`
  return { id, user_id: userId, title: '', notes: null, start_date: date, start_time: hhmm(time), end_date: date, end_time: end, repeat: 'never', reminder_minutes: null, deleted_at: null }
}

/** Why an event can't be saved yet, if anything is wrong. */
export function eventProblem(e: EventRow): 'title' | 'end' | null {
  if (!e.title.trim()) return 'title'
  if (e.end_date < e.start_date) return 'end'
  if (e.start_time && e.end_time && e.end_date === e.start_date && e.end_time < e.start_time) return 'end'
  return null
}
