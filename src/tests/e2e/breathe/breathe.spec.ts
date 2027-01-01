import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { isSafari } from '../support/devices'
// Wording comes from the messages file, so changing a message never breaks a test.
import { cycleMs, PATTERN_NAMES, PATTERNS } from '../../../breathe/breathe'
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

  test('another pattern starts over with its own rhythm, and is there next time', async ({ page }) => {
    await page.goto('/')
    const open = page.getByTestId('breathe-open').locator('visible=true')
    await open.click()
    const win = breatheWindow(page)
    const chip = (name: string) => win.getByTestId('breathe-pattern').getByRole('button', { name, exact: true })
    await expect(chip(msg.breathe.patterns.calm)).toHaveAttribute('aria-pressed', 'true')
    await page.clock.runFor(20_000)
    await expect(win.getByTestId('breathe-time')).toHaveText('04:40')

    await chip(msg.breathe.patterns.box).click()
    await expect(win.getByTestId('breathe-time')).toHaveText('05:00')
    await expect(win.getByTestId('breathe-word')).toHaveText(msg.breathe.in)
    await expect(win.getByTestId('breathe-how')).toHaveText(msg.breathe.how.box)
    await page.clock.runFor(4_500)
    await expect(win.getByTestId('breathe-word')).toHaveText(msg.breathe.hold)

    await win.getByRole('button', { name: msg.breathe.close }).click()
    await open.click()
    await expect(chip(msg.breathe.patterns.box)).toHaveAttribute('aria-pressed', 'true')
  })

  test('on a phone held sideways, everything fits without scrolling', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('breathe-open').locator('visible=true').click()
    await page.setViewportSize({ width: 740, height: 360 })
    await expect(breatheWindow(page).getByTestId('breathe-pause')).toBeInViewport({ ratio: 1 })
    await expect(breatheWindow(page).getByTestId('breathe-word')).toBeInViewport({ ratio: 1 })
  })

  test('the ring turns exactly when the words do, in every pattern', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('breathe-open').locator('visible=true').click()
    const win = breatheWindow(page)
    for (const pattern of PATTERN_NAMES) {
      await win.getByTestId('breathe-pattern').getByRole('button', { name: msg.breathe.patterns[pattern], exact: true }).click()
      // Its lengths are written again in style.css: when each step ends, and how big the ring is then.
      const ring = await win.locator(`.breathe-ring[data-pattern="${pattern}"]`).evaluate((el) => {
        const effect = el.getAnimations()[0]!.effect as KeyframeEffect
        const cycle = effect.getTiming().duration as number
        return { cycle, turns: effect.getKeyframes().slice(1).map((k) => [Math.round((k.computedOffset * cycle) / 100) * 100, k.scale]) }
      })
      let at = 0
      let size = '0.6'
      const turns = PATTERNS[pattern].map(([breath, seconds]) => {
        at += seconds * 1000
        if (breath !== 'hold') size = breath === 'in' ? '1' : '0.6'
        return [at, size]
      })
      expect(ring, pattern).toEqual({ cycle: cycleMs(pattern), turns })
    }
  })
})
