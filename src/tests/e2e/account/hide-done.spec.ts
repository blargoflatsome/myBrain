import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { messages as msg } from '../../../messages'
import { taskRow } from '../../support/rows'

// SPEC §5 Account page, Hide what's done: chosen in Account Settings, kept on this device.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
const DAY = '2026-11-10'

let server: FakeSupabase
const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

async function hide(page: Page, what: 'tasks' | 'vault') {
  await open(page, '/account')
  const box = page.getByTestId(`hide-done-${what}`)
  await expect(box).not.toBeChecked()
  await box.check()
  await expect(page.getByTestId('hide-done-settings').getByRole('status')).toHaveText(msg.profile.saved)
  await page.reload()
  await expect(box).toBeChecked()
}
const titles = (page: Page) => page.getByTestId('task-title').filter({ visible: true })
const crossOff = (page: Page, title: string) => page.getByRole('button', { name: msg.tasks.crossOff(title) }).click()

test('completed tasks leave the list with Undo in their place; a past day still shows what was finished then', async ({ page }) => {
  server.seed('tasks', [
    taskRow({ id: 't1', title: 'Pay rent', due_date: DAY }),
    taskRow({ id: 't2', title: 'Mow lawn', due_date: DAY }),
    taskRow({ id: 't3', title: 'Buy milk', due_date: '2026-11-09', status: 'done', completed_at: '2026-11-09T15:00:00Z' }),
  ])
  await hide(page, 'tasks')
  await page.goto('/tasks')
  await crossOff(page, 'Pay rent')
  await expect(titles(page)).toHaveText(['Mow lawn'])
  await expect(page.getByTestId('undo-line')).toContainText(msg.undo.completed('Pay rent'))
  await expect.poll(() => server.lastWrite('tasks')).toMatchObject({ id: 't1', status: 'done', deleted_at: null })
  await page.getByTestId('undo-button').click()
  await expect(titles(page)).toHaveCount(2)

  await crossOff(page, 'Pay rent')
  await crossOff(page, 'Mow lawn')
  await expect(page.getByTestId('tasks-line')).toHaveText(msg.tasks.allDone)
  await page.getByRole('button', { name: msg.tasks.day.previous }).click()
  await expect(titles(page)).toHaveText(['Buy milk'])
})

test('grouped by tag, crossing off everything in a section keeps every Undo in reach', async ({ page }) => {
  server.seed('tasks', ['Fix roof', 'Mow lawn', 'Buy milk'].map((title, i) => taskRow({ id: `t${i}`, title, due_date: DAY })))
  server.seed('tags', [{ id: 'tag-house', name: 'house' }])
  server.seed('item_tags', ['t0', 't1'].map((item_id) => ({ id: `l-${item_id}`, tag_id: 'tag-house', item_type: 'task', item_id })))
  await hide(page, 'tasks')
  await page.goto('/tasks')
  await page.getByTestId('tag-view').click()
  await page.getByTestId('tag-view-group').check()
  await crossOff(page, 'Fix roof')
  await crossOff(page, 'Mow lawn')
  await expect(titles(page)).toHaveText(['Buy milk'])
  await expect(page.getByTestId('undo-line')).toHaveCount(2)
})

test('the calendar leaves completed tasks out, so they take none of a day’s places', async ({ page }) => {
  server.seed('tasks', [1, 2, 3, 4].map((n) => taskRow({ id: `t${n}`, title: `Task ${n}`, due_date: '2026-11-12', ...(n === 1 ? { status: 'done', completed_at: '2026-11-09T15:00:00Z' } : {}) })))
  await hide(page, 'tasks')
  await page.goto('/calendar')
  await expect(page.locator('.cal-task')).toHaveText(['Task 2', 'Task 3', 'Task 4'])
  await expect(page.locator('.cal-more')).toHaveCount(0)
})

test('checked Vault items leave their bucket with Undo in their place, and Show checked brings them into view', async ({ page }) => {
  server.seed('vault_buckets', [{ id: 'b1', name: 'Groceries', position: 7, checkable: true, starred: false }])
  server.seed('vault_items', ['Milk', 'Eggs'].map((title, i) => ({ id: `v${i}`, bucket_id: 'b1', title, checked: false, created_at: `2026-11-01T00:00:0${i}Z` })))
  await hide(page, 'vault')
  await page.goto('/vault?bucket=b1')
  const rows = page.getByTestId('vault-item')
  await page.getByRole('checkbox', { name: msg.vault.check('Milk') }).click()
  await expect(rows).toHaveText(['Eggs'])
  await page.getByTestId('undo-button').click()
  await expect(rows).toHaveText(['Milk', 'Eggs'])

  await page.getByRole('checkbox', { name: msg.vault.check('Milk') }).click()
  await page.getByRole('checkbox', { name: msg.vault.check('Eggs') }).click()
  await expect(page.getByText(msg.vault.allChecked)).toBeVisible()
  await expect(page.getByRole('button', { name: msg.vault.clearChecked })).toHaveCount(0)
  await page.getByRole('button', { name: msg.vault.showChecked(2) }).click()
  await expect(rows).toHaveText(['Milk', 'Eggs'])
  await expect(page.getByRole('button', { name: msg.vault.clearChecked })).toBeVisible()
  await page.getByRole('button', { name: msg.vault.hideChecked }).click()
  await expect(rows).toHaveCount(0)
})
