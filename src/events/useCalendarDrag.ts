// SPEC §5 Calendar, Dragging: an unfinished task or a one-time event of mine dropped on another day (or time, in Week and
// Day) moves there, with Undo. What can't move goes back to where it was and says why.
import type { CalendarOptions, EventDropInfo } from '@fullcalendar/vue3'
import { ref, type Ref } from 'vue'
import type { useUndoInPlace } from '@/composables/useUndoInPlace'
import { movedEvent, myPlace, stillCounts, type CalendarItem } from '@/events/rules'
import { messages } from '@/messages'
import { useBrainStore } from '@/stores/brain'
import { useCelebrateStore } from '@/stores/celebrate'
import { findRow } from '@/sync/useRows'
import { readTables } from '@/sync/db'
import type { EventRow } from '@/sync/types'
import { checkedReminder } from '@/tasks/newTask'
import { moveTask } from '@/tasks/rules'
import { dayLabel, dayTimeLabel } from '@/ui/dates'

/** An event with guests waiting for me to say it should move. */
export interface AskedMove {
  event: EventRow
  to: EventRow
  when: string
  guests: number
}

const whenOf = (e: EventRow) => (e.start_time ? dayTimeLabel(e.start_date, e.start_time) : dayLabel(e.start_date))

/** The calendar's drag options, and the question a move with guests waits on (`asked`). */
export function useCalendarDrag(d: {
  today: Ref<string>
  undoable: ReturnType<typeof useUndoInPlace>
  /** The page's own save, which offers to let guests know about a new date. */
  saveEvent: (e: EventRow) => Promise<void>
}) {
  const brain = useBrainStore()
  const celebrate = useCelebrateStore()
  const m = messages.calendar.move
  const asked = ref<AskedMove | null>(null)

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

  async function dropEvent(id: string, date: string, time: string | null): Promise<string | null> {
    const event = await findRow('events', id)
    if (!event || !brain.db) return m.gone
    // Read now, not from the page, so a guest is never missed.
    const { invites } = await readTables(brain.db, { invites: 'event_invites' })
    if (event.cancelled_at || myPlace(event, invites, brain.userId) !== 'mine') return m.gone
    if (event.repeat !== 'never') return m.repeats
    const to = movedEvent(event, date, time)
    const guests = invites.filter((i) => i.event_id === id && stillCounts(i.response)).length
    if (guests) {
      // SPEC §2 Confirm before impact: it goes back until I say so.
      asked.value = { event, to, when: whenOf(to), guests }
      return ''
    }
    await moveEvent(event, to)
    return null
  }

  async function moveEvent(before: EventRow, to: EventRow) {
    const times = ({ start_date, start_time, end_date, end_time }: EventRow) => ({ start_date, start_time, end_date, end_time })
    await d.saveEvent({ ...((await findRow('events', before.id)) ?? before), ...times(to) })
    d.undoable.offer(messages.undo.movedTo(before.title, whenOf(to)), async () => {
      const now = await findRow('events', before.id)
      if (now) await d.saveEvent({ ...now, ...times(before) })
    })
  }

  /** I said yes to `asked` (the window clears it as it closes). */
  async function confirmMove() {
    const move = asked.value
    if (move) await moveEvent(move.event, move.to)
  }

  async function eventDrop(info: EventDropInfo) {
    const { kind, itemId } = info.event.extendedProps as CalendarItem['extendedProps']
    const date = info.event.startStr.slice(0, 10)
    try {
      const why = kind === 'task' ? await dropTask(itemId, date) : await dropEvent(itemId, date, info.event.allDay ? null : info.event.startStr.slice(11, 16))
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
  return { options, asked, confirmMove }
}
