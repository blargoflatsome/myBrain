// SPEC §5 Calendar, Dragging: an unfinished task or an event of mine dropped on another day (or time, in Week and Day)
// moves there, with Undo; a repeating one takes the ones after it along. What can't move goes back to where it was and says why.
import type { CalendarOptions, EventDropInfo } from '@fullcalendar/vue3'
import { ref, type Ref } from 'vue'
import type { useUndoInPlace } from '@/composables/useUndoInPlace'
import { movedEvent, movedSeries, myPlace, occursOn, stillCounts, type CalendarItem } from '@/events/rules'
import { messages } from '@/messages'
import { sayWhy } from '@/server/server'
import { useBrainStore } from '@/stores/brain'
import { useCelebrateStore } from '@/stores/celebrate'
import { findRow } from '@/sync/useRows'
import { readTables } from '@/sync/db'
import type { EventRow } from '@/sync/types'
import { checkedReminder } from '@/tasks/newTask'
import { moveTask } from '@/tasks/rules'
import { dayLabel, dayTimeLabel } from '@/ui/dates'

/** An event that repeats or has guests, waiting for me to say it should move. */
export interface AskedMove {
  title: string
  when: string
  body: string
  confirm: string
  /** How many guests still count (not No or dropped out); any show the Let them know box. */
  guests: number
  move: () => Promise<void>
}

const whenOf = (e: EventRow) => (e.start_time ? dayTimeLabel(e.start_date, e.start_time) : dayLabel(e.start_date))

const times = ({ start_date, start_time, end_date, end_time, repeat_until = null }: EventRow) => ({ start_date, start_time, end_date, end_time, repeat_until })

/** The calendar's drag options, and the question some moves wait on (`asked`). */
export function useCalendarDrag(d: {
  today: Ref<string>
  undoable: ReturnType<typeof useUndoInPlace>
  /** The page's own save, which offers to let guests know about a new date. */
  saveEvent: (e: EventRow) => Promise<void>
  /** Send the change notice now, and open the messages I send myself. */
  tellGuests: (e: EventRow) => Promise<void>
  /** Ask whether to send it. */
  offerNotice: (e: EventRow) => void
}) {
  const brain = useBrainStore()
  const celebrate = useCelebrateStore()
  const m = messages.calendar.move
  const asked = ref<AskedMove | null>(null)
  /** The window's Let them know box, ticked each time it opens. */
  const tell = ref(true)

  /** Why it stays where it is, or null once it has moved. */
  async function dropTask(id: string, date: string): Promise<string | null> {
    const before = await findRow('tasks', id)
    if (!before || before.status !== 'open') return m.gone
    if (date < d.today.value) return m.past
    const next = moveTask(before, date)
    const reminder = checkedReminder(next, before)
    if (reminder === 'past') return m.reminderPast
    await brain.saveTask({ ...next, reminder_time: reminder })
    d.undoable.offer(messages.undo.movedTo(before.title, dayLabel(date)), async () => {
      // Only the day goes back: anything else changed since stays.
      const now = await findRow('tasks', id)
      if (now) await brain.saveTask({ ...now, due_date: before.due_date, reminder_time: before.reminder_time })
    })
    return null
  }

  async function dropEvent(id: string, day: string, date: string, time: string | null): Promise<string | null> {
    const event = await findRow('events', id)
    if (!event || !brain.db) return m.gone
    // Read now, not from the page, so a guest is never missed.
    const { invites } = await readTables(brain.db, { invites: 'event_invites' })
    if (event.cancelled_at || myPlace(event, invites, brain.userId) !== 'mine') return m.gone
    const all = invites.filter((i) => i.event_id === id)
    const guests = all.filter((i) => stillCounts(i.response)).length
    // SPEC §2 Confirm before impact: what asks goes back until I say so.
    const ask = (question: Pick<AskedMove, 'when' | 'body' | 'confirm' | 'move'>) => {
      tell.value = guests > 0
      asked.value = { title: event.title, guests, ...question, body: [question.body, guests ? m.guests.body(guests) : ''].filter(Boolean).join(' ') }
      return ''
    }
    if (event.repeat !== 'never') {
      const { ends, next } = movedSeries(event, day, { date, time }, crypto.randomUUID())
      if (event.repeat === 'weekdays' && !occursOn(next, date)) return m.weekend
      const move = !ends ? () => moveEvent(event, next, guests) : all.length ? () => splitWithGuests(event, ends, next) : () => splitSeries(event, ends, next)
      return ask({ when: whenOf(next), body: ends ? m.series.body : m.series.bodyFirst, confirm: m.series.confirm, move })
    }
    const to = movedEvent(event, date, time)
    if (guests) return ask({ when: whenOf(to), body: '', confirm: m.guests.confirm, move: () => moveEvent(event, to, guests) })
    await moveEvent(event, to, 0)
    return null
  }

  async function moveEvent(before: EventRow, to: EventRow, guests: number) {
    const told = guests > 0 && tell.value
    const saved = await brain.saveEvent({ ...((await findRow('events', before.id)) ?? before), ...times(to) })
    d.undoable.offer(messages.undo.movedTo(before.title, whenOf(to)), async () => {
      const now = await findRow('events', before.id)
      // Guests who heard about the move can hear about this too; the rest have nothing to hear.
      if (now) await (guests && !told ? brain.saveEvent : d.saveEvent)({ ...now, ...times(before) })
    })
    if (told) await d.tellGuests(saved)
  }

  async function splitSeries(before: EventRow, ends: EventRow, next: EventRow) {
    // The new series first: stopped halfway, some days show twice rather than going missing.
    await brain.saveEvent(next)
    const now = (await findRow('events', before.id)) ?? before
    await brain.saveEvent({ ...now, repeat_until: ends.repeat_until })
    d.undoable.offer(messages.undo.movedTo(before.title, whenOf(next)), async () => {
      const old = await findRow('events', before.id)
      if (old) await brain.saveEvent({ ...old, repeat_until: before.repeat_until ?? null })
      await brain.deleteEvent(next.id)
    })
  }

  /** The other way round from `splitSeries`: the moved days keep the event, so its guests' answers and links stay. */
  async function splitWithGuests(before: EventRow, ends: EventRow, next: EventRow) {
    const told = tell.value
    const earlier = next.id
    const moved = { ...next, id: before.id }
    await brain.splitSeries({ ...ends, id: earlier }, moved)
    const line = messages.undo.movedTo(before.title, whenOf(next))
    const undo = async () => {
      try {
        await brain.joinSeries(before, earlier)
        if (told) d.offerNotice(before)
      } catch (err) {
        sayFailed(err)
        d.undoable.offer(line, undo)
      }
    }
    d.undoable.offer(line, undo)
    if (told) await d.tellGuests(moved)
  }

  const sayFailed = (err: unknown) => celebrate.say(sayWhy(err, { offline: m.offline, limit: m.failed, failed: m.failed }))

  /** I said yes to `asked` (the window clears it as it closes). */
  async function confirmMove() {
    try {
      await asked.value?.move()
    } catch (err) {
      sayFailed(err)
    }
  }

  async function eventDrop(info: EventDropInfo) {
    const { kind, itemId, date: day } = info.event.extendedProps as CalendarItem['extendedProps']
    const date = info.event.startStr.slice(0, 10)
    try {
      const why = kind === 'task' ? await dropTask(itemId, date) : await dropEvent(itemId, day, date, info.event.allDay ? null : info.event.startStr.slice(11, 16))
      if (why === null) return
      if (why) celebrate.say(why)
    } catch (err) {
      console.error(err)
      celebrate.say(m.failed)
    }
    info.revert()
  }

  const options: CalendarOptions = {
    // A press this long picks an item up on a touch screen; anything shorter still scrolls or opens it.
    longPressDelay: 500,
    // An all-day item stays all day, and a timed one keeps a time.
    eventAllow: (to, dragged) => !dragged || to.allDay === dragged.allDay,
    eventDrop,
  }
  return { options, asked, tell, confirmMove }
}
