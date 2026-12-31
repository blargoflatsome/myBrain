import { expect, test } from '@playwright/test'
import { scan } from '../support/axe'
import { watchCsp } from '../support/csp'
import { FakeSupabase } from '../support/fakeSupabase'
import { expectNoSidewaysScroll } from '../support/layout'
import { PAGES } from '../support/pages'
import { seedData } from '../support/pageSeeds'

// What every page must do, checked in one visit each: SPEC §8 the security policy blocks nothing it needs, §2 it meets
// WCAG 2.2 AA, and it reflows at 320 px (1.4.10). A new page joins by a row in support/pages.ts.
test.use({ timezoneId: 'America/New_York', locale: 'en-US', colorScheme: 'dark', contextOptions: { reducedMotion: 'reduce' } })
const NOW = new Date('2026-11-11T01:00:00Z') // Tue Nov 10 2026, 8:00 pm in New York

for (const { name, path, ready, setup } of PAGES) {
  test(`SPEC §2, §8 ${name}: nothing blocked, WCAG 2.2 AA, no sideways scroll at 320 px`, async ({ page }) => {
    const server = new FakeSupabase()
    await server.install(page)
    seedData(server)
    await setup?.(server, page)
    await page.clock.install({ time: NOW })
    const blocked = watchCsp(page)
    await page.goto(path)
    await expect(ready(page)).toBeVisible()
    // Every list and lazy part has arrived, so all of it is checked.
    await page.waitForLoadState('networkidle')
    expect(blocked).toEqual([])
    await scan(page, name)
    // Shrinking an open page lays it out as opening it at 320 px does (DECISIONS 2026-12-30), without a second visit.
    await page.setViewportSize({ width: 320, height: 640 })
    await expectNoSidewaysScroll(page, name)
  })
}
