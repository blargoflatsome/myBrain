import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { expectFocused } from '../support/focus'
import { goTo, expectPath } from '../support/nav'
import { messages as msg } from '../../../messages'

// SPEC §5 Help: under More and on the Account page; topic links take you (and keyboard focus) to the topic, and stay in
// view: a side menu on wide screens, a pinned Topics button and window on narrow ones.
test.describe('SPEC §5 Help', () => {
  test.beforeEach(async ({ page }) => {
    await new FakeSupabase().install(page)
  })

  test('Help is under More; the side menu moves focus to a topic, stays in view and marks it', async ({ page }) => {
    await page.goto('/tasks')
    await goTo(page, msg.nav.help)
    await expectPath(page, '/help')
    const topic = msg.help.topics.at(-1)!
    const menu = page.getByRole('navigation', { name: msg.help.topicsLabel })
    await menu.getByRole('link', { name: topic.title }).click()
    await expect(page.getByTestId('help-topic').last()).toBeFocused()
    await expect(page.getByRole('heading', { name: topic.title, level: 2 })).toBeInViewport()
    await expect(menu).toBeInViewport()
    await expect(menu.getByRole('link', { name: topic.title })).toHaveAttribute('aria-current', 'location')
  })

  test('scrolled to the bottom, the side menu marks the last topic, however short', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 })
    await page.goto('/help')
    const last = page.getByRole('navigation', { name: msg.help.topicsLabel }).getByRole('link', { name: msg.help.topics.at(-1)!.title })
    // Scrolled again until it sticks: the page grows as its pictures load.
    await expect(async () => {
      await page.mouse.wheel(0, 100_000)
      await expect(last).toHaveAttribute('aria-current', 'location', { timeout: 500 })
    }).toPass()
  })

  test('narrow screens: the Topics button stays in view, and its window works by keyboard', { tag: '@phone' }, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    // With reduce motion the jump is instant, so where the topic lands is measured after it lands.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/help')
    const button = page.getByTestId('help-topics-button')
    await page.getByTestId('help-topic').nth(5).scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport()

    const topic = msg.help.topics[8]!
    await button.focus()
    await page.keyboard.press('Enter')
    const topicsWindow = page.getByRole('dialog', { name: msg.help.topicsLabel })
    await expect(topicsWindow).toBeVisible()
    const link = topicsWindow.getByRole('link', { name: topic.title })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(topicsWindow).toBeHidden()
    const section = page.locator(`#${topic.id}`)
    await expectFocused(section)
    // The topic's top isn't hidden behind the pinned Topics bar (WCAG 2.4.11).
    await expect(section).toBeInViewport()
    await expect.poll(async () => (await section.boundingBox())!.y - (await button.boundingBox())!.y - (await button.boundingBox())!.height).toBeGreaterThan(0)

    // Escape closes the window and gives focus back to the button.
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(topicsWindow).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(topicsWindow).toBeHidden()
    await expectFocused(button)
  })

  test('the Account page links to Help', async ({ page }) => {
    await page.goto('/account')
    await page.getByTestId('account-help').getByRole('link').click()
    await expectPath(page, '/help')
  })
})
