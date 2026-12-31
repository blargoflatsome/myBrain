import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { isSafari } from '../support/devices'
// Wording comes from the messages file, so changing a message never breaks a test.
import { CYCLE_MS, IN_MS } from '../../../breathe/breathe'
import { messages as msg } from '../../../messages'

const NOW = new Date('2026-11-15T14:00:00Z')
let server: FakeSupabase

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.clock.install({ time: NOW })
})

const breatheWindow = (page: Page) => page.getByRole('dialog', { name: msg.breathe.heading })

test.describe('Spec §5 Breathe', { tag: '@phone' }, () => {
  test('opens from the header: 5 minutes, in then out with the ring, and ends with a closing line', async ({ page }) => {
    test.skip(isSafari(test.info()), 'fast-forwarding 5 minutes of quarter-second ticks is slow on WebKit; the same logic runs on Chrome')
    await page.goto('/')
    await expect(page.getByRole('heading', { name: msg.dashboard.heading, level: 1 })).toBeVisible()
    const open = page.getByTestId('breathe-open').locator('visible=true')
    await open.click()
    const win = breatheWindow(page)
    await expect(win.getByTestId('breathe-time')).toHaveText('05:00')
    await expect(win.getByTestId('breathe-word')).toHaveText(msg.breathe.in)
    // The ring is biggest just as the words change (its lengths are written again in style.css).
    const ring = await win.locator('.breathe-ring').evaluate((el) => {
      const effect = el.getAnimations()[0]!.effect as KeyframeEffect
      return { cycle: effect.getTiming().duration as number, peak: effect.getKeyframes().find((k) => k.scale === '1')!.offset! }
    })
    expect([ring.cycle, Math.round(ring.peak * ring.cycle)]).toEqual([CYCLE_MS, IN_MS])
    await page.clock.runFor(4_500)
    await expect(win.getByTestId('breathe-word')).toHaveText(msg.breathe.out)
    await page.clock.runFor(8_000)
    await expect(win.getByTestId('breathe-word')).toHaveText(msg.breathe.in)
    await page.clock.runFor(5 * 60_000)
    await expect(win.getByTestId('breathe-done')).toHaveText(msg.breathe.done)
    await expect(win.getByTestId('breathe-time')).toHaveText('00:00')
    // Kept for its trophies (SPEC §5 Trophies, Breathing days).
    await expect.poll(() => server.written('activity_log').map((r) => r.kind)).toContain('breathe')
    await win.getByRole('button', { name: msg.breathe.finish, exact: true }).click()
    await expect(win).toBeHidden()
    await page.clock.runFor(10)
    await expect(open).toBeFocused()
  })
})
