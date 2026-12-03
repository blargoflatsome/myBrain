import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Dashboard From the Vault and Orphans Tidy up the Vault: old Vault items come back one at a time.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
// Months after the seeded rows were last changed (Nov 6), so they're old enough to come back and to tidy.
const NOW = new Date('2027-03-01T15:00:00Z')
let server: FakeSupabase

async function open(page: Page, path: string) {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}
const lastItem = () => server.written('vault_items').at(-1)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  server.seed('vault_items', [
    { id: 'v1', bucket_id: 'bucket-1', title: 'Try the ramen place', notes: '<p>On 5th street</p>', created_at: '2026-06-01T00:00:00Z' },
    { id: 'v2', bucket_id: 'bucket-1', title: 'Learn to juggle', created_at: '2026-07-01T00:00:00Z' },
    { id: 'milk', bucket_id: 'bucket-0', title: 'Milk', created_at: '2026-05-01T00:00:00Z' }, // a list bucket: never comes back
  ])
})

test('From the Vault brings back old items one at a time: Keep holds one off and shows the next; Delete shows the next with Undo (SPEC §5 From the Vault)', async ({ page }) => {
  await open(page, '/')
  const card = page.getByTestId('dash-from-vault')
  await expect(card.getByTestId('from-vault-title')).toHaveText('Try the ramen place')
  await card.getByTestId('from-vault-keep').click()
  await expect.poll(() => lastItem()).toMatchObject({ id: 'v1', resurfaced_at: expect.stringMatching(/^2027-03-01T/) })
  await expect(card.getByTestId('from-vault-title')).toHaveText('Learn to juggle')

  await card.getByTestId('from-vault-delete').click()
  await expect.poll(() => lastItem()).toMatchObject({ id: 'v2', deleted_at: expect.any(String) })
  await expect(card.getByTestId('from-vault-title')).toHaveCount(0) // nothing left, but the Undo line stays
  await card.getByTestId('undo-line').getByRole('button', { name: msg.undo.undo }).click()
  await expect(card.getByTestId('from-vault-title')).toHaveText('Learn to juggle')
})

test('long typed text in From the Vault and the Tidy up card fits at 320 px with no sideways scroll', async ({ page }) => {
  const LONG = 'Remember to call the insurance company about the claim from the car accident last spring before Friday'
  const LINK = 'https://example.com/a/really/long/link/that/someone/pasted/without/any/spaces/in/it/at/all?with=query&and=more'
  server.seed('vault_items', [{ id: 'v0', bucket_id: 'bucket-1', title: LINK, notes: `<p>${LONG} ${LONG}</p>`, created_at: '2026-01-01T00:00:00Z' }])
  await page.setViewportSize({ width: 320, height: 640 })
  const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await open(page, '/')
  await expect(page.getByTestId('from-vault-title')).toHaveText(LINK)
  await noSideways()
  await page.goto('/orphans')
  await page.getByTestId('tidy-start').click()
  // Seeded last, it's the newest of the old items, so it comes third.
  for (const title of ['Try the ramen place', 'Learn to juggle']) {
    await expect(page.getByTestId('tidy-title')).toHaveText(title)
    await page.getByTestId('tidy-keep').click()
  }
  await expect(page.getByTestId('tidy-title')).toHaveText(LINK)
  await noSideways()
})

test('Tidy up the Vault on Orphans goes through old items one at a time with Keep, Toss and Edit (SPEC §5 Tidy up the Vault)', async ({ page }) => {
  await open(page, '/orphans')
  await page.getByRole('button', { name: msg.inbox.tidy.start(2) }).click()
  const card = page.getByTestId('tidy-card')
  await expect(page.getByTestId('tidy-position')).toContainText(msg.inbox.position(1, 2))
  await expect(card.getByTestId('tidy-title')).toHaveText('Try the ramen place')
  await card.getByTestId('tidy-keep').click()
  await expect.poll(() => lastItem()).toMatchObject({ id: 'v1', resurfaced_at: expect.stringMatching(/^2027-03-01T/) })

  await expect(page.getByTestId('tidy-position')).toContainText(msg.inbox.position(2, 2))
  await card.getByTestId('tidy-toss').click()
  await expect.poll(() => lastItem()).toMatchObject({ id: 'v2', deleted_at: expect.any(String) })
  await expect(page.getByTestId('tidy-done')).toBeVisible()
  await page.getByTestId('undo-line').getByRole('button', { name: msg.undo.undo }).click()
  await expect(card.getByTestId('tidy-title')).toHaveText('Learn to juggle')
  await card.getByTestId('tidy-edit').click()
  await page.getByRole('dialog', { name: msg.vault.itemEditor.heading }).getByRole('button', { name: msg.vault.itemEditor.save }).click()
  await expect(page.getByTestId('tidy-done')).toBeVisible()
})
