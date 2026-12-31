import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { messages as msg } from '../../../messages'
import { eventRow, taskRow } from '../../support/rows'

// SPEC §5 Calendar, Dragging. NOW is Tuesday, November 10, 2026, 9 am in New York.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
const m = msg.calendar.move

let server: FakeSupabase
const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

const item = (page: Page, title: string) => page.locator('.cal-wrap').getByText(title).first()
/** Low in a day's square in Month view, clear of the items at its top. */
const spotIn = async (page: Page, date: string) => {
  const box = (await page.locator(`.cal-wrap [data-date="${date}"]`).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.7 }
}
async function dragTo(page: Page, title: string, date: string) {
  // Picking it up can scroll the page, so where the day is gets measured after.
  await item(page, title).hover()
  const to = await spotIn(page, date)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.mouse.up()
}

test('a task dropped on another day moves there, and Undo puts back only its day', async ({ page }) => {
  server.seed('tasks', [taskRow({ id: 't1', title: 'Pay rent', due_date: '2026-11-11' })])
  await open(page, '/calendar')
  await dragTo(page, 'Pay rent', '2026-11-19')
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-19' })
  await expect(page.getByTestId('undo-line')).toContainText('Pay rent')
  await page.getByTestId('undo-button').click()
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-11' })
})

test('what can’t move springs back and says why: a task to a past day, a weekday event to a weekend; a finished task can’t be picked up', async ({ page }) => {
  server.seed('tasks', [
    taskRow({ id: 't1', title: 'Pay rent', due_date: '2026-11-11' }),
    taskRow({ id: 't2', title: 'Mow lawn', due_date: '2026-11-12', status: 'done', completed_at: '2026-11-09T15:00:00Z' }),
  ])
  server.seed('events', [eventRow({ id: 'e2', title: 'Standup', start_date: '2026-11-27', repeat: 'weekdays' })])
  await open(page, '/calendar')
  const start = (await item(page, 'Pay rent').boundingBox())!
  await dragTo(page, 'Pay rent', '2026-11-04')
  await expect(page.getByText(m.past)).toBeVisible()
  await expect.poll(async () => (await item(page, 'Pay rent').boundingBox())!.x).toBeCloseTo(start.x, 0)
  await dragTo(page, 'Standup', '2026-11-21')
  await expect(page.getByText(m.weekend)).toBeVisible()
  await dragTo(page, 'Mow lawn', '2026-11-19')
  await expect(page.getByTestId('undo-line')).toHaveCount(0)
  expect([...server.written('tasks'), ...server.written('events')]).toEqual([])
})

test('an event with guests asks before it moves, and lets them know unless I untick it', async ({ page }) => {
  server.seed('events', [eventRow({ id: 'e1', title: 'Dinner', start_date: '2026-11-11', start_time: '18:00:00', end_time: '20:00:00' })])
  server.seed('event_invites', [{ id: 'i1', event_id: 'e1', name: 'Carol', email: 'carol@example.com', phone: null, response: 'yes' }])
  await open(page, '/calendar')
  server.rpcResults.event_changed = [{ invite_id: 'i1', name: 'Carol', email: 'carol@example.com', phone: null, body: 'Now on Thursday' }]
  const ask = page.getByRole('alertdialog').filter({ hasText: m.guests.body(1) })
  await dragTo(page, 'Dinner', '2026-11-19')
  await ask.getByRole('button', { name: m.guests.keep }).click()
  await expect(ask).toBeHidden()
  expect(server.written('events')).toEqual([])

  await dragTo(page, 'Dinner', '2026-11-19')
  await ask.getByRole('button', { name: m.guests.confirm }).click()
  await expect.poll(() => server.lastWrite('events')).toMatchObject({ id: 'e1', start_date: '2026-11-19', start_time: '18:00:00', end_date: '2026-11-19', end_time: '20:00:00' })
  // Carol has no account, so her message comes up for me to send.
  await expect(page.getByRole('dialog').filter({ hasText: 'Carol' })).toBeVisible()
  expect(server.rpcArgs.filter((c) => c.name === 'event_changed')).toEqual([{ name: 'event_changed', args: { event: 'e1' } }])
})

test('unticking Let them know moves an event without telling anyone, also on Undo', async ({ page }) => {
  server.seed('events', [eventRow({ id: 'e1', title: 'Dinner', start_date: '2026-11-11' })])
  server.seed('event_invites', [{ id: 'i1', event_id: 'e1', name: 'Carol', email: 'carol@example.com', phone: null, response: 'yes' }])
  await open(page, '/calendar')
  const ask = page.getByRole('alertdialog').filter({ hasText: m.guests.body(1) })
  await dragTo(page, 'Dinner', '2026-11-19')
  await ask.getByLabel(m.guests.tell).uncheck()
  await ask.getByRole('button', { name: m.guests.confirm }).click()
  await expect.poll(() => server.lastWrite('events')).toMatchObject({ start_date: '2026-11-19' })
  await page.getByTestId('undo-button').click()
  await expect.poll(() => server.lastWrite('events')).toMatchObject({ start_date: '2026-11-11' })
  await expect(page.getByRole('heading', { name: msg.connections.letEveryoneKnow.heading })).toHaveCount(0)
  expect(server.rpcCalls).not.toContain('event_changed')
})

/** The days Club is on in the month shown. */
const clubDays = (page: Page) => () => page.locator('.cal-wrap [data-date]').filter({ hasText: 'Club' }).evaluateAll((cells) => cells.map((c) => c.getAttribute('data-date')))
const TUESDAYS = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08']
const MOVED = ['2026-11-03', '2026-11-10', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-10']
async function dragThirdClub(page: Page) {
  await page.locator('.cal-wrap [data-date="2026-11-17"]').getByText('Club').hover()
  const to = await spotIn(page, '2026-11-19')
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.mouse.up()
}

test('a repeating event asks, then moves that one and the ones after it; Undo makes it one series again', async ({ page }) => {
  server.seed('events', [eventRow({ id: 'e1', title: 'Club', start_date: '2026-11-03', repeat: 'weekly', notes: 'Bring cake' })])
  await open(page, '/calendar')
  const days = clubDays(page)
  await expect.poll(days).toEqual(TUESDAYS)
  const ask = page.getByRole('alertdialog').filter({ hasText: m.series.body })
  await dragThirdClub(page)
  await expect(ask.getByLabel(m.guests.tell)).toHaveCount(0)
  await ask.getByRole('button', { name: m.guests.keep }).click()
  await expect.poll(days).toEqual(TUESDAYS)
  expect(server.written('events')).toEqual([])

  await dragThirdClub(page)
  await ask.getByRole('button', { name: m.series.confirm }).click()
  await expect.poll(days).toEqual(MOVED)
  await expect.poll(() => server.lastWrite('events')).toMatchObject({ id: 'e1', start_date: '2026-11-03', repeat_until: '2026-11-16' })
  expect(server.written('events')[0]).toMatchObject({ title: 'Club', start_date: '2026-11-19', repeat: 'weekly', notes: 'Bring cake' })
  await page.getByTestId('undo-button').click()
  await expect.poll(days).toEqual(TUESDAYS)
})

test('a repeating event with guests moves on the server, keeping the event for the moved days; if that fails, nothing moves', async ({ page }) => {
  const club = eventRow({ id: 'e1', title: 'Club', start_date: '2026-11-03', repeat: 'weekly' })
  const carol = { id: 'i1', event_id: 'e1', name: 'Carol', email: null, phone: null, response: 'yes' as const }
  server.seed('events', [club])
  server.seed('event_invites', [carol])
  await open(page, '/calendar')
  const days = clubDays(page)
  await expect.poll(days).toEqual(TUESDAYS)
  const ask = page.getByRole('alertdialog').filter({ hasText: m.series.body })

  server.failRpc = true
  await dragThirdClub(page)
  await ask.getByRole('button', { name: m.series.confirm }).click()
  await expect(page.getByText(m.failed).or(page.getByText(m.offline))).toBeVisible()
  expect(await days()).toEqual(TUESDAYS)

  server.failRpc = false
  let earlier = ''
  server.rpcResults.split_series = (a: Record<string, string>) => {
    earlier = a.earlier!
    server.seed('events', [{ ...club, id: earlier, repeat_until: a.last_day }, { ...club, start_date: a.new_start_date!, end_date: a.new_end_date! }])
    server.seed('event_invites', [{ ...carol, id: 'i2', event_id: earlier }])
    return null
  }
  server.rpcResults.join_series = () => {
    server.seed('events', [{ ...club, id: earlier, deleted_at: '2026-11-10T14:00:00Z' }, club])
    return null
  }
  server.rpcResults.event_changed = []
  await dragThirdClub(page)
  await ask.getByRole('button', { name: m.series.confirm }).click()
  await expect.poll(days).toEqual(MOVED)
  await expect.poll(() => server.rpcArgs.filter((c) => c.name === 'event_changed').map((c) => c.args)).toEqual([{ event: 'e1' }])
  expect(server.rpcArgs.find((c) => c.name === 'split_series')?.args).toMatchObject({ event: 'e1', last_day: '2026-11-16', new_start_date: '2026-11-19', new_repeat_until: null })
  await page.getByTestId('undo-button').click()
  await expect.poll(days).toEqual(TUESDAYS)
  expect(server.rpcArgs.find((c) => c.name === 'join_series')?.args).toMatchObject({ event: 'e1', earlier, old_start_date: '2026-11-03' })
  // They were told it moved, so I can tell them it moved back.
  await expect(page.getByRole('heading', { name: msg.connections.letEveryoneKnow.heading })).toBeVisible()
})

test('in Week an event lands at the time it’s dropped, as long as before', async ({ page }) => {
  server.seed('events', [eventRow({ id: 'e1', title: 'Dentist', start_date: '2026-11-10', start_time: '10:00:00', end_time: '11:30:00' })])
  await open(page, '/calendar')
  await page.getByRole('button', { name: msg.calendar.views.week, exact: true }).click()
  const event = page.locator('.cal-event')
  await event.hover({ position: { x: 20, y: 10 } })
  const box = (await event.boundingBox())!
  await page.mouse.down()
  // The event is an hour and a half tall, so two hours down is its height times 2 / 1.5.
  await page.mouse.move(box.x + 20, box.y + 10 + (box.height * 2) / 1.5, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => server.lastWrite('events')).toMatchObject({ id: 'e1', start_date: '2026-11-10', start_time: '12:00', end_date: '2026-11-10', end_time: '13:30' })
})

test('on a touch screen, press and hold picks a task up; a quick swipe over it only scrolls', { tag: '@phone' }, async ({ page }, info) => {
  test.skip(info.project.name !== 'android-phone', 'real touch input runs on the phone')
  server.seed('tasks', [taskRow({ id: 't1', title: 'Rent', due_date: '2026-11-11' })])
  await open(page, '/calendar')
  const cdp = await page.context().newCDPSession(page)
  async function finger(hold: number) {
    const from = (await item(page, 'Rent').boundingBox())!
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2]
    const to = await spotIn(page, '2026-11-19')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    // eslint-disable-next-line no-restricted-syntax -- how long the finger is held still
    await page.waitForTimeout(hold)
    for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + ((to.x - x) * k) / 8, y: y + ((to.y - y) * k) / 8 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await finger(0)
  await expect(page.getByTestId('undo-line')).toHaveCount(0)
  expect(server.written('tasks')).toEqual([])
  await finger(800)
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-19' })
})
