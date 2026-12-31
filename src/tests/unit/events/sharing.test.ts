import { describe, expect, it } from 'vitest'
import { icsFile } from '@/events/ics'
import { inviteLink, shareHref } from '@/events/sharing'

const TZ = 'America/New_York'

describe('Spec §5 Shared events: calendar files', () => {
  it('a timed event, in UTC, with its repeat', () => {
    const ics = icsFile(
      { uid: 'abc', title: 'Party, with cake', notes: 'Bring games', start_date: '2026-11-20', start_time: '19:00:00', end_date: '2026-11-20', end_time: '22:00:00', repeat: 'weekly', timezone: TZ },
      new Date('2026-11-07T12:00:00Z'),
    )
    expect(ics).toContain('DTSTART:20261121T000000Z')
    expect(ics).toContain('DTEND:20261121T030000Z')
    expect(ics).toContain('SUMMARY:Party\\, with cake')
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
  })
  it('a series that ends stops after its last day, also when it is late in the evening', () => {
    const series = { uid: 'x', title: 'Club', start_date: '2026-10-20', end_date: '2026-10-20', repeat: 'weekly', repeat_until: '2026-11-17', timezone: TZ } as const
    // The clocks go back on November 1: the last one, 10 pm on November 17, is 03:00 UTC the next day.
    expect(icsFile({ ...series, start_time: '22:00:00', end_time: '23:00:00' })).toContain('RRULE:FREQ=WEEKLY;UNTIL=20261118T045959Z')
    expect(icsFile({ ...series, start_time: null, end_time: null })).toContain('RRULE:FREQ=WEEKLY;UNTIL=20261117\r\n')
  })
  it('an all-day event ends the day after', () => {
    const ics = icsFile({ uid: 'x', title: 'Trip', start_date: '2026-11-20', start_time: null, end_date: '2026-11-22', end_time: null, repeat: 'never', timezone: TZ })
    expect(ics).toContain('DTSTART;VALUE=DATE:20261120')
    expect(ics).toContain('DTEND;VALUE=DATE:20261123')
  })
})

describe('Spec §5 Shared events: reaching guests one at a time', () => {
  it('a guest gets a private link', () => {
    expect(inviteLink('inv1', 'tok', 'https://myadhdbrain.netlify.app')).toBe('https://myadhdbrain.netlify.app/rsvp/inv1/tok')
  })
  it('opens the messaging app for a phone number, or the email app for an email', () => {
    expect(shareHref({ phone: '(555) 010-3000', email: null, subject: 's', body: 'Hi & bye' }, false)).toBe('sms:5550103000?body=Hi%20%26%20bye')
    // iPhones need sms:NUMBER&body= to fill in the text (SPEC §10 iPhone).
    expect(shareHref({ phone: '(555) 010-3000', email: null, subject: 's', body: 'Hi & bye' }, true)).toBe('sms:5550103000&body=Hi%20%26%20bye')
    expect(shareHref({ phone: null, email: 'c@x.com', subject: 'Hi', body: 'Yo' })).toBe('mailto:c%40x.com?subject=Hi&body=Yo')
  })
})
