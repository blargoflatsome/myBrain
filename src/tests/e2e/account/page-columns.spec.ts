import { expect, test, type Locator, type Page } from '@playwright/test'
import { messages as msg } from '../../../messages'
import { questRow, taskRow } from '../../support/rows'
import { FakeSupabase } from '../support/fakeSupabase'
import { expectNoSidewaysScroll } from '../support/layout'
import { openAt } from '../support/nav'

// SPEC §2 Columns, and §5 Account page, Page width: the widest a page gets.
test.use({ viewport: { width: 1600, height: 900 } })
const open = openAt(new Date('2026-11-10T14:00:00Z'))
let server: FakeSupabase
test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.addInitScript(() => localStorage.setItem('my-brain:full-width', '1'))
})
/** How many different left edges these have: the columns they're in. */
const columns = (rows: Locator) => rows.evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().left))).size)
/** How many different top and bottom edges these have: one of each per row when its cards are the same height. */
const edges = (rows: Locator) => rows.evaluateAll((els) => {
  const boxes = els.map((el) => el.getBoundingClientRect())
  return { tops: new Set(boxes.map((b) => Math.round(b.top))).size, bottoms: new Set(boxes.map((b) => Math.round(b.bottom))).size }
})
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 2 })

test('rows go in three, two or one columns as the window changes, with cards in a row the same height', async ({ page }) => {
  server.seed('quests', Array.from({ length: 6 }, (_, i) => questRow({ id: `q${i}`, title: i ? `Quest ${i}` : 'A quest with a long name that takes more lines. '.repeat(4) })))
  await open(page, '/quests')
  const rows = page.getByTestId('quest-row')
  await expect(rows).toHaveCount(6)
  for (const [width, count] of [[1600, 3], [1180, 2], [820, 2], [700, 1]] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => columns(rows), `${width}`).toBe(count)
    expect(await edges(rows), `${width}`).toEqual({ tops: 6 / count, bottoms: 6 / count })
    await expectNoSidewaysScroll(page)
  }
})

test('the page is never wider than 1.618 times the space under the header', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1080 })
  await open(page, '/tasks')
  await expect(page.getByRole('heading', { name: msg.tasks.heading, level: 1 })).toBeVisible()
  const ratio = await page.evaluate(() => {
    const space = window.innerHeight - document.querySelector('[data-testid="app-header"]')!.getBoundingClientRect().height
    return document.querySelector('#content main')!.getBoundingClientRect().width / space
  })
  expect(ratio).toBeCloseTo(1.618, 2)
})

test('Tasks shows my day, Misc. and Blocked side by side, and unblocking the last one keeps its Undo', async ({ page }) => {
  server.seed('tasks', [
    taskRow({ id: 'a', title: 'Call the vet', due_date: '2026-11-10' }),
    taskRow({ id: 'b', title: 'Clean the fridge' }),
    taskRow({ id: 'c', title: 'Hang the shelf', blocked_at: '2026-11-09T12:00:00Z', blocked_reason: 'No brackets' }),
  ])
  await open(page, '/tasks')
  for (const title of ['Call the vet', 'Clean the fridge', 'Hang the shelf']) await expect(page.getByText(title, { exact: true })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await page.getByRole('button', { name: /^Unblock/ }).click()
  await expect(heading(page, msg.tasks.blocked.tab)).toBeVisible()
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(page.getByRole('button', { name: /^Unblock/ })).toBeVisible()

  // With room for two, Blocked is a tab beside Misc.
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(page.getByText('Call the vet', { exact: true })).toBeVisible()
  await page.getByTestId('blocked-tab').click()
  await expect(page.getByText('Hang the shelf', { exact: true })).toBeVisible()
  await expect(page.getByText('Clean the fridge', { exact: true })).toBeHidden()
})

test('an upright iPad has the bottom tabs instead of the side menu, and nothing hides behind them', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  server.seed('tasks', [taskRow({ id: 'a', title: 'Call the vet', due_date: '2026-11-10' }), taskRow({ id: 'b', title: 'Clean the fridge' })])
  await open(page, '/tasks')
  const tabs = page.getByTestId('bottom-tabs')
  await expect(tabs).toBeVisible()
  await expect(page.getByTestId('nav-more')).toHaveCount(0)
  await expect(page.getByTestId('header-home')).toBeVisible()
  await expect(page.getByText('Call the vet', { exact: true })).toBeVisible()
  await expect(page.getByText('Clean the fridge', { exact: true })).toBeVisible()
  const top = async (at: Locator) => (await at.boundingBox())!.y
  const bottom = async (at: Locator) => { const b = (await at.boundingBox())!; return b.y + b.height }
  expect(await bottom(page.getByTestId('capture-button'))).toBeLessThanOrEqual(await top(tabs))
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  expect(await bottom(page.getByTestId('app-footer'))).toBeLessThanOrEqual(await top(tabs) + 1)

  await tabs.getByRole('link', { name: msg.nav.calendar }).click()
  await page.getByTestId('open-unscheduled').click()
  await expect.poll(async () => Math.round((await bottom(page.getByTestId('unscheduled'))) - (await top(tabs)))).toBeLessThanOrEqual(1)

  // Turned sideways the side menu is back; so it is upright with the full width off.
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(page.getByTestId('nav-more')).toBeVisible()
  await expect(tabs).toBeHidden()
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(tabs).toBeVisible()
  await page.goto('/account')
  await page.getByTestId('full-width').uncheck()
  await expect(page.getByTestId('nav-more')).toBeVisible()
  await expect(tabs).toBeHidden()
})
