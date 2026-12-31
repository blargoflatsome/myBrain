import { describe, expect, it } from 'vitest'
import { movedEvent } from '@/events/rules'
import { eventRow } from '@/tests/support/rows'

const timed = (start_date: string, start_time: string, end_date: string, end_time: string) => eventRow({ id: 'e', title: 'Dinner', start_date, start_time, end_date, end_time })

describe('SPEC §5 Calendar, Dragging: an event keeps its length wherever it lands', () => {
  it.each([
    ['another day, same time', timed('2026-11-10', '15:00:00', '2026-11-10', '16:30:00'), '2026-12-01', '15:00', ['2026-12-01', '15:00:00', '2026-12-01', '16:30:00']],
    ['another time', timed('2026-11-10', '15:00:00', '2026-11-10', '16:30:00'), '2026-11-11', '09:15', ['2026-11-11', '09:15', '2026-11-11', '10:45']],
    ['late enough to end after midnight', timed('2026-11-10', '15:00:00', '2026-11-10', '16:30:00'), '2026-11-30', '23:00', ['2026-11-30', '23:00', '2026-12-01', '00:30']],
    ['one that ran past midnight, now earlier', timed('2026-11-10', '23:00:00', '2026-11-11', '01:00:00'), '2026-11-12', '20:00', ['2026-11-12', '20:00', '2026-11-12', '22:00']],
    ['all day for three days', eventRow({ id: 'e', title: 'Trip', start_date: '2026-11-10', end_date: '2026-11-12' }), '2026-11-29', null, ['2026-11-29', null, '2026-12-01', null]],
  ])('%s', (_what, event, date, time, [start_date, start_time, end_date, end_time]) => {
    expect(movedEvent(event, date!, time)).toEqual({ ...event, start_date, start_time, end_date, end_time })
  })
})
