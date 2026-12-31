import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { messages as msg } from '../../../messages'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:00:00Z')

let server: FakeSupabase

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Journal: save status, like Google Docs', () => {
  test('offline it says the writing is saved on this device and will sync later', async ({ page, context }) => {
    await open(page, '/journal')
    await expect(page.getByRole('textbox', { name: msg.journal.writeLabel })).toBeVisible()
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await page.getByRole('textbox', { name: msg.journal.writeLabel }).click()
    await page.keyboard.type('On the train')
    await page.getByRole('heading', { name: msg.nav.journal, level: 1 }).click()
    await expect(page.getByTestId('journal-today').getByTestId('save-status')).toHaveText(msg.journal.savedOnDevice)
    await context.setOffline(false)
  })
})
