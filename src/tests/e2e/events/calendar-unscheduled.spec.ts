import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { expectNoSidewaysScroll } from '../support/layout'
import { messages as msg } from '../../../messages'
import { eventRow, taskRow } from '../../support/rows'

// SPEC §5 Calendar, Unscheduled and Dragging. NOW is Tuesday, November 10, 2026, 9 am in New York.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const open = openAt(new Date('2026-11-10T14:00:00Z'))
let server: FakeSupabase

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

const list = (page: Page) => page.getByTestId('unscheduled')
const row = (page: Page, title: string) => list(page).getByTestId('unscheduled-task').filter({ hasText: title })
const onCalendar = (page: Page, title: string) => page.locator('.cal-wrap').getByText(title).first()
const middle = async (target: ReturnType<Page['locator']>, down = 0.5) => {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height * down }
}
const day = (page: Page, date: string) => page.locator(`.cal-wrap [data-date="${date}"]`).first()

async function drag(page: Page, from: ReturnType<Page['locator']>, to: () => Promise<{ x: number; y: number }>) {
  await from.hover()
  const start = await middle(from)
  await page.mouse.down()
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 3 })
  const end = await to()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()
}

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 900 } })
  test.skip(({ isMobile }) => isMobile, 'the finger test below runs on phones')

  test('a task dropped on a day gets that day and leaves the list; Undo brings it back; the list stays open next time', async ({ page }) => {
    server.seed('tasks', [taskRow({ id: 't1', title: 'Call the vet' }), taskRow({ id: 't2', title: 'Pay rent', due_date: '2026-11-11' })])
    await open(page, '/calendar')
    await page.getByTestId('open-unscheduled').click()
    await expect(list(page).getByTestId('unscheduled-task')).toHaveText([/Call the vet/])
    await drag(page, row(page, 'Call the vet'), () => middle(day(page, '2026-11-19'), 0.7))
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-19' })
    await expect(day(page, '2026-11-19')).toContainText('Call the vet')
    await expect(list(page)).toContainText(msg.calendar.unscheduled.empty)
    // Dropping it isn't also a tap.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByTestId('undo-button').click()
    await expect(row(page, 'Call the vet')).toBeVisible()
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: null })

    await open(page, '/calendar')
    await expect(list(page)).toBeVisible()
  })

  test('a day that’s gone refuses it and says why; a time in Week counts as its day', async ({ page }) => {
    server.seed('tasks', [taskRow({ id: 't1', title: 'Call the vet' })])
    await open(page, '/calendar')
    await page.getByTestId('open-unscheduled').click()
    await drag(page, row(page, 'Call the vet'), () => middle(day(page, '2026-11-04'), 0.7))
    await expect(page.getByText(msg.calendar.move.past)).toBeVisible()
    await expect(row(page, 'Call the vet')).toBeVisible()
    expect(server.written('tasks')).toEqual([])

    await page.getByRole('button', { name: msg.calendar.views.week, exact: true }).click()
    const heading = page.locator('.cal-wrap [data-date="2026-11-12"]').first()
    await drag(page, row(page, 'Call the vet'), async () => ({ x: (await middle(heading)).x, y: 600 }))
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-12' })
  })

  test('a task dragged off the calendar loses its day and reminder, and Undo brings both back; an event has nowhere to drop', async ({ page }) => {
    server.seed('tasks', [taskRow({ id: 't1', title: 'Pay rent', due_date: '2026-11-11', due_by: '2026-11-30', priority: 3, reminder_time: '18:00:00' })])
    server.seed('events', [eventRow({ id: 'e1', title: 'Dinner', start_date: '2026-11-12' })])
    await open(page, '/calendar')
    const spot = page.getByTestId('unschedule-here')
    await expect(spot).toHaveCount(0)
    await drag(page, onCalendar(page, 'Pay rent'), () => middle(spot))
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: null, reminder_time: null, due_by: '2026-11-30' })
    expect(server.written('tasks')).toHaveLength(1)
    await expect(onCalendar(page, 'Pay rent')).toHaveCount(0)
    await expect(spot).toHaveCount(0)
    await expect(page.getByTestId('undo-line')).toContainText(msg.undo.unscheduled('Pay rent'))
    await page.getByTestId('undo-button').click()
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ due_date: '2026-11-11', reminder_time: expect.stringMatching(/^18:00/) })

    // The open list takes it too.
    await page.getByTestId('open-unscheduled').click()
    await drag(page, onCalendar(page, 'Pay rent'), () => middle(list(page)))
    await expect(row(page, 'Pay rent')).toBeVisible()

    await onCalendar(page, 'Dinner').hover()
    await page.mouse.down()
    await page.mouse.move(700, 700, { steps: 5 })
    await expect(spot).toHaveCount(0)
    await page.mouse.up()
  })

  test('without dragging, tapping a task opens it to pick a date', async ({ page }) => {
    server.seed('tasks', [taskRow({ id: 't1', title: 'Call the vet' })])
    await open(page, '/calendar')
    await page.getByTestId('open-unscheduled').click()
    await row(page, 'Call the vet').getByRole('button').click()
    const editor = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await editor.getByLabel(msg.capture.taskDateLabel).fill('2026-11-20')
    await editor.getByRole('button', { name: msg.tasks.editor.save }).click()
    await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-20' })
  })
})

test('on a narrow screen the whole month shows, with the list starting where it ends', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  server.seed('tasks', Array.from({ length: 12 }, (_, i) => taskRow({ id: `t${i}`, title: `Task number ${i}`, due_by: '2026-11-30' })))
  await open(page, '/calendar')
  await page.getByTestId('open-unscheduled').click()
  const edges = () => page.evaluate(() => {
    const [cal, list, header] = ['.cal-wrap', '[data-testid="unscheduled"]', 'header'].map((s) => document.querySelector(s)!.getBoundingClientRect())
    return { gap: Math.round(Math.abs(list!.top - cal!.bottom)), monthInView: cal!.top >= header!.bottom, height: list!.height, below: Math.round(innerHeight - list!.bottom) }
  })
  await expect.poll(edges).toMatchObject({ gap: 0, monthInView: true })
  const { height, below } = await edges()
  expect(height).toBeLessThan(180)
  // On a taller screen the month grows, so the list is still at the bottom; closing it puts the month back.
  await list(page).getByRole('button', { name: msg.calendar.unscheduled.close }).click()
  await page.setViewportSize({ width: 390, height: 950 })
  const month = async () => (await page.locator('.cal-wrap').boundingBox())!.height
  const before = await month()
  await page.getByTestId('open-unscheduled').click()
  await expect.poll(edges).toMatchObject({ gap: 0, monthInView: true, below })
  expect(await month()).toBeGreaterThan(before)
  await list(page).getByRole('button', { name: msg.calendar.unscheduled.close }).click()
  await expect.poll(month).toBe(before)
  await page.getByTestId('open-unscheduled').click()
  // Scrolled past the calendar, the list stays joined to it.
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  await expect.poll(edges).toMatchObject({ gap: 0 })
  await expectNoSidewaysScroll(page)
})

test('on a phone, press and hold drags a task out of the list, which gets out of the way, and back off the calendar', { tag: '@phone' }, async ({ page }, info) => {
  test.skip(info.project.name !== 'android-phone', 'real touch input runs on the phone')
  server.seed('tasks', [taskRow({ id: 't1', title: 'Vet' })])
  await open(page, '/calendar')
  await page.getByTestId('open-unscheduled').click()
  await expect(list(page)).toBeInViewport()
  await expectNoSidewaysScroll(page)
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
  async function finger(from: ReturnType<Page['locator']>, held: () => Promise<void>, to: () => Promise<{ x: number; y: number }>) {
    const start = await middle(from)
    await touch('touchStart', start)
    await held()
    const end = await to()
    for (let k = 1; k <= 8; k++) await touch('touchMove', { x: start.x + ((end.x - start.x) * k) / 8, y: start.y + ((end.y - start.y) * k) / 8 })
    await touch('touchEnd')
  }
  await finger(row(page, 'Vet'), () => expect(list(page)).not.toBeInViewport(), () => middle(day(page, '2026-11-19'), 0.7))
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: '2026-11-19' })
  await expect(list(page)).toBeInViewport()

  await list(page).getByRole('button', { name: msg.calendar.unscheduled.close }).click()
  const spot = page.getByTestId('unschedule-here')
  await finger(onCalendar(page, 'Vet'), () => expect(spot).toBeVisible(), () => middle(spot))
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', due_date: null })
})
