import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { messages } from '../../../messages'
import { FakeSupabase } from '../support/fakeSupabase'
import { expectNoSidewaysScroll } from '../support/layout'
import { openAt } from '../support/nav'

test('SPEC §5 Color palette: choose a labeled palette with the keyboard and keep it on reload', { tag: '@phone' }, async ({ page }) => {
  const server = new FakeSupabase()
  await server.install(page)
  await openAt(new Date('2026-11-10T14:00:00Z'))(page, '/account')

  // FakeSupabase opens Account Settings on load.
  const picker = page.getByTestId('account-group-settings').getByTestId('color-palette-picker')
  const trigger = picker.getByTestId('fold-header')
  async function openPicker() {
    await expect(trigger).toBeVisible()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(picker).toHaveAttribute('open', '')
  }

  await openPicker()

  const teal = picker.getByRole('button', { name: messages.colorPalette.options.teal, exact: true })
  await teal.press('Enter')
  await expect(trigger).toBeFocused()
  await expect(trigger).toContainText(messages.colorPalette.options.teal)
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(23, 25, 24)')

  await page.reload()
  await expect(trigger).toContainText(messages.colorPalette.options.teal)
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(23, 25, 24)')
  await openPicker()
  await expect(teal).toHaveAttribute('aria-pressed', 'true')
  await expectNoSidewaysScroll(page)
  const scan = await new AxeBuilder({ page }).include('[data-testid="color-palette-setting"]').analyze()
  expect(scan.violations).toEqual([])
})
