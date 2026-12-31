import { describe, expect, it } from 'vitest'
import { movedEvent, movedSeries, movedUntil, occurrences } from '@/events/rules'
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

describe('SPEC §5 Calendar, Dragging: a repeating event moves from the dragged one on', () => {
  const club = eventRow({ id: 'e', title: 'Club', start_date: '2026-11-03', start_time: '18:00:00', end_date: '2026-11-03', end_time: '19:00:00', repeat: 'weekly' })
  const days = (e: typeof club | null) => (e ? occurrences(e, '2026-11-01', '2026-12-05') : [])

  it.each([
    ['a later one', club, '2026-11-17', '2026-11-19', ['2026-11-03', '2026-11-10'], ['2026-11-19', '2026-11-26', '2026-12-03']],
    ['the first, so all of them', club, '2026-11-03', '2026-11-05', [], ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03']],
    ['back over an earlier one, which stays', club, '2026-11-17', '2026-11-09', ['2026-11-03', '2026-11-10'], ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']],
    ['one of a series that ends, which keeps as many', { ...club, repeat_until: '2026-11-24' }, '2026-11-17', '2026-11-19', ['2026-11-03', '2026-11-10'], ['2026-11-19', '2026-11-26']],
  ])('%s', (_what, event, day, date, before, after) => {
    const { ends, next } = movedSeries(event, day, { date, time: '18:00' }, 'new')
    expect([days(ends), days(next)]).toEqual([before, after])
    expect(next.id).toBe(ends ? 'new' : 'e')
  })

  it('editing its start moves its end along, so the series never ends before it starts', () => {
    expect(movedUntil({ ...club, repeat_until: '2026-11-24' }, '2026-12-01')).toBe('2026-12-22')
    expect(movedUntil(club, '2026-12-01')).toBeNull()
  })
})
