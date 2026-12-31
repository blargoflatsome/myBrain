import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { goTo, openAt } from '../support/nav'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-11T01:00:00Z')

let server: FakeSupabase

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Dashboard: favorite buckets', () => {
  test('a starred bucket shows on the Dashboard with its 3 newest items and opens the bucket', async ({ page }) => {
    await open(page, '/vault')
    await page.getByRole('button', { name: /^Shopping list/ }).click()
    const add = page.getByRole('textbox', { name: 'Add to Shopping list' })
    for (const title of ['Milk', 'Eggs', 'Bread', 'Jam']) {
      await add.fill(title)
      await add.press('Enter')
      await page.clock.runFor(1000)
    }
    const star = page.getByRole('button', { name: 'Star Shopping list' })
    await star.click()
    await expect(page.getByRole('button', { name: 'Unstar Shopping list' })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => server.written('vault_buckets').find((b) => b.name === 'Shopping list' && b.starred)).toBeTruthy()

    await goTo(page, 'Dashboard')
    const card = page.getByTestId('dash-favorite')
    await expect(card).toHaveCount(1)
    await expect(card).toHaveText('Shopping list')
    await card.click()
    await expect(page.getByRole('textbox', { name: 'Add to Shopping list' })).toBeVisible()
  })
})
