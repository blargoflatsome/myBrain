import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { messages as msg } from '../../../messages'
import { scan } from '../support/axe'
import { taskRow } from '../../support/rows'
import { expectNoSidewaysScroll } from '../support/layout'

// SPEC §5 Tasks, Blocked. Tue Nov 10 2026, 9:00 am in New York.
test.use({ timezoneId: 'America/New_York' })
const m = msg.tasks.blocked
let server: FakeSupabase

const task = (id: string, title: string, extra = {}) => taskRow({ id, title, due_date: '2026-11-10', created_at: '2026-11-01T00:00:00Z', ...extra })
const row = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title, hasNot: page.getByTestId('undo-button') })

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.clock.install({ time: new Date('2026-11-10T14:00:00Z') })
})

test('blocking from the editor keeps what I typed there and moves the task to a Blocked tab that only then appears', async ({ page }) => {
  server.seed('tasks', [task('a', 'fix the bike'), task('b', 'water plants')])
  await page.goto('/tasks')
  await expect(row(page, 'fix the bike')).toBeVisible()
  await expect(page.getByTestId('blocked-tab')).toHaveCount(0)

  await row(page, 'fix the bike').getByTestId('task-title').click()
  const editor = page.getByRole('dialog', { name: msg.tasks.editor.heading })
  await editor.getByRole('textbox', { name: msg.tasks.editor.title }).fill('fix the red bike')
  await editor.getByTestId('task-block').click()
  const dialog = page.getByRole('dialog', { name: m.heading })
  await expect(dialog.getByLabel(m.reasonLabel)).toBeFocused()
  await dialog.getByLabel(m.reasonLabel).fill('Waiting for the new tyre')
  await dialog.getByRole('button', { name: m.block }).click()

  await expect(dialog).toBeHidden()
  await expect(row(page, 'fix the red bike')).toHaveCount(0)
  await expect(row(page, 'water plants')).toBeVisible()
  await page.getByTestId('blocked-tab').click()
  await expect(row(page, 'fix the red bike').getByTestId('blocked-reason')).toHaveText('Waiting for the new tyre')
  await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', title: 'fix the red bike', blocked_reason: 'Waiting for the new tyre', status: 'open' })
})

test('Unblock puts it back on Today with Undo; the tab goes once I leave it empty', async ({ page }) => {
  server.seed('tasks', [task('a', 'fix the bike', { due_date: '2026-11-05', blocked_at: '2026-11-04T15:00:00Z', blocked_reason: 'tyre' })])
  await page.goto('/tasks')
  await page.getByTestId('blocked-tab').click()
  await row(page, 'fix the bike').getByTestId('task-unblock').click()
  await expect(row(page, 'fix the bike')).toHaveCount(0)
  await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ due_date: '2026-11-10', blocked_at: null })
  await page.getByRole('button', { name: msg.undo.undo, exact: true }).click()
  await expect(row(page, 'fix the bike').getByTestId('blocked-reason')).toHaveText('tyre')

  await row(page, 'fix the bike').getByTestId('task-unblock').click()
  await page.getByRole('tab', { name: msg.tasks.todayHeading }).click()
  await expect(page.getByTestId('blocked-tab')).toHaveCount(0)
  await expect(row(page, 'fix the bike').getByTestId('task-title')).not.toHaveClass(/text-carried/)
})

test('crossing one off in the tab leaves Undo, which brings it back still blocked', async ({ page }) => {
  server.seed('tasks', [task('a', 'fix the bike', { blocked_at: '2026-11-04T15:00:00Z', blocked_reason: 'tyre' })])
  await page.goto('/tasks')
  await page.getByTestId('blocked-tab').click()
  const since = await row(page, 'fix the bike').getByTestId('blocked-since').innerText()
  await row(page, 'fix the bike').getByRole('button', { name: msg.tasks.crossOff('fix the bike') }).click()
  await expect(row(page, 'fix the bike')).toHaveCount(0)
  await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', status: 'done' })
  await page.getByRole('button', { name: msg.undo.undo, exact: true }).click()
  await expect(row(page, 'fix the bike').getByTestId('blocked-reason')).toHaveText('tyre')
  await expect(row(page, 'fix the bike').getByTestId('blocked-since')).toHaveText(since)
  await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', status: 'open', blocked_reason: 'tyre' })
})

test('unblocking from the editor is not written over by the editor saving first', async ({ page }) => {
  server.seed('tasks', [task('a', 'fix the bike', { blocked_at: '2026-11-04T15:00:00Z' })])
  await page.goto('/tasks?task=a')
  await page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByTestId('task-unblock').click()
  await page.getByRole('tab', { name: msg.tasks.todayHeading }).click()
  await expect(row(page, 'fix the bike')).toBeVisible()
  await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', blocked_at: null })
})

test('when saving fails, closing the editor drops the unblock that was waiting for it', async ({ page }) => {
  server.seed('tasks', [task('a', 'fix the bike', { blocked_at: '2026-11-04T15:00:00Z' })])
  await page.goto('/tasks?task=a')
  const editor = page.getByRole('dialog', { name: msg.tasks.editor.heading })
  await expect(editor.getByTestId('task-unblock')).toBeVisible()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () {
      Object.assign(window, { putRefused: true })
      throw new DOMException('full', 'QuotaExceededError')
    }
    Object.assign(window, { restorePut: () => (IDBObjectStore.prototype.put = put) })
  })
  await editor.getByTestId('task-unblock').click()
  await expect.poll(() => page.evaluate(() => 'putRefused' in window)).toBe(true)
  await expect(editor).toBeVisible()
  await page.evaluate(() => (window as unknown as { restorePut: () => unknown }).restorePut())
  await editor.getByRole('button', { name: msg.tasks.editor.close, exact: true }).last().click()
  await expect(editor).toBeHidden()
  await expect(row(page, 'fix the bike').getByTestId('blocked-since')).toBeVisible()
  await expect(page.getByTestId('undo-button')).toHaveCount(0)
  expect(server.written('tasks')).toHaveLength(0)
})

test('one step blocked from its page shows in the tab with its task, and is marked on the task’s page', async ({ page }) => {
  server.seed('tasks', [task('p', 'paint the room'), task('s', 'buy paint', { parent_id: 'p', due_date: null })])
  await page.goto('/steps/s')
  await page.getByTestId('task-block').click()
  await page.getByRole('dialog', { name: m.heading }).getByRole('button', { name: m.block }).click()
  await expect(page.getByTestId('blocked-since')).toBeVisible()
  await page.getByTestId('step-back').click()
  await expect(page.getByTestId('step-blocked')).toBeVisible()
  await page.getByTestId('task-back').click()
  await page.getByTestId('blocked-tab').click()
  await expect(row(page, 'buy paint').getByTestId('task-parent')).toHaveText('paint the room')
})

test('the tab and its window pass axe and fit a long reason at 320 px', async ({ page }) => {
  const long = `Waiting for ${'a-very-long-word'.repeat(12)} https://example.com/${'path/'.repeat(30)}`
  server.seed('tasks', [task('a', 'fix the bike', { blocked_at: '2026-11-04T15:00:00Z', blocked_reason: long })])
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/tasks')
  await page.getByTestId('blocked-tab').click()
  await expect(page.getByTestId('blocked-reason')).toBeVisible()
  await expectNoSidewaysScroll(page)
  await scan(page, 'Blocked tab')
  await page.getByTestId('task-block').click()
  const dialog = page.getByRole('dialog', { name: m.editHeading })
  await expect(dialog.getByLabel(m.reasonLabel)).toHaveValue(long)
  await expectNoSidewaysScroll(dialog)
  await scan(page, 'Blocked window')
})
