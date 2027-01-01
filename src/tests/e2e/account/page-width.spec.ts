import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { expectNoSidewaysScroll } from '../support/layout'

// SPEC §5 Account page, Page width.
test.use({ viewport: { width: 1600, height: 900 } })
const open = openAt(new Date('2026-11-10T14:00:00Z'))
/** How much of the space beside the menu the page fills, from 0 to 1. */
const fills = (page: Page) => page.locator('#content main').evaluate((el) => el.clientWidth / el.parentElement!.clientWidth)

test('my pages stay in a column until I turn on the full width; the Journal keeps its column', async ({ page }) => {
  await new FakeSupabase().install(page)
  await open(page, '/tasks')
  expect(await fills(page)).toBeLessThan(0.5)

  await open(page, '/account')
  await page.getByTestId('full-width').check()
  // The page I'm on changes at once.
  await expect.poll(() => fills(page)).toBeGreaterThan(0.95)
  for (const path of ['/tasks', '/calendar', '/vault', '/']) {
    await open(page, path)
    await expect.poll(() => fills(page), path).toBeGreaterThan(0.95)
    await expectNoSidewaysScroll(page)
  }
  await open(page, '/journal')
  expect(await fills(page)).toBeLessThan(0.5)

  await open(page, '/account')
  await page.getByTestId('full-width').uncheck()
  await expect.poll(() => fills(page)).toBeLessThan(0.6)
})
