import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Dashboard: Widgets (hide or move any part, with Arrange) and the Important widget.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
let server: FakeSupabase
const m = msg.dashboard

async function open(page: Page, path = '/') {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test('Arrange hides or moves any part; a hidden part leaves a line to bring it back, and the layout is saved to my profile (SPEC §5 Widgets)', async ({ page }) => {
  await open(page)
  await expect(page.getByTestId('dash-important')).toBeVisible()
  await page.getByTestId('dash-arrange').click()
  const arrange = page.getByTestId('arrange-dashboard')
  await arrange.getByRole('switch', { name: m.show(m.widgets.important.name) }).uncheck()
  await expect(page.getByTestId('dash-important')).toHaveCount(0)

  // Move Up next to the top with the keyboard on its handle.
  const handle = arrange.getByTestId('arrange-upNext').getByRole('button', { name: msg.routines.editor.drag(m.widgets.upNext.name) })
  await handle.focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(arrange.getByRole('listitem').first()).toHaveAttribute('data-testid', 'arrange-upNext')
  await expect(arrange.getByTestId('arrange-status')).toHaveText(m.moved(m.widgets.upNext.name, 1, 8)) // said once, by where it went
  await arrange.getByRole('button', { name: m.done }).click()

  await expect(page.getByTestId('dash-hidden')).toContainText(m.hiddenCount(1))
  await expect.poll(() => server.written('profiles').at(-1)?.dashboard_layout).toEqual(expect.arrayContaining([{ id: 'important', hidden: true }]))
  const layout = server.written('profiles').at(-1)!.dashboard_layout as { id: string }[]
  expect(layout[0]).toEqual({ id: 'upNext' })

  // Up next now comes before the chalkboard; the layout is kept on reload.
  await page.reload()
  const upNext = page.getByTestId('up-next')
  const board = page.getByTestId('dash-top')
  expect((await upNext.boundingBox())!.y).toBeLessThan((await board.boundingBox())!.y)

  // Reset brings everything back, with Undo where the button was.
  await page.getByTestId('dash-hidden').getByRole('button', { name: m.arrange }).click()
  await page.getByTestId('arrange-reset').click()
  await expect(page.getByTestId('dash-important')).toBeVisible()
  await expect(arrange.getByTestId('undo-line')).toContainText(m.resetDone)
})

test('hiding Post Its also takes Post It off Capture’s chips (SPEC §5 Widgets)', async ({ page }) => {
  await open(page)
  await page.getByTestId('dash-arrange').click()
  await page.getByTestId('arrange-dashboard').getByRole('switch', { name: m.show(m.widgets.postIts.name) }).uncheck()
  await page.getByTestId('arrange-dashboard').getByRole('button', { name: m.done }).click()
  await page.goto('/capture')
  await expect(page.getByTestId('capture-types').getByRole('button', { name: msg.capture.destinations.task })).toBeVisible()
  await expect(page.getByTestId('capture-types').getByRole('button', { name: msg.capture.destinations.postit })).toHaveCount(0)
})

test('the Important widget lists High tasks, priority habits and starred things by type; See all opens Search already filtered (SPEC §5 Important widget)', async ({ page }) => {
  server.seed('tasks', [
    { id: 't1', title: 'Pay rent', due_date: null, priority: 3, status: 'open', source: 'manual' },
    { id: 't2', title: 'Water plants', due_date: null, priority: 1, status: 'open', source: 'manual' },
  ])
  server.seed('vault_items', [
    { id: 'v1', bucket_id: 'bucket-1', title: 'Luigi’s', important: true },
    { id: 'v2', bucket_id: 'bucket-1', title: 'Thai Garden', important: true },
    { id: 'v3', bucket_id: 'bucket-1', title: 'Pho Real', important: true },
    { id: 'v4', bucket_id: 'bucket-1', title: 'Taco Town', important: true },
  ])
  await open(page)
  const widget = page.getByTestId('dash-important')
  await expect(widget.getByTestId('search-result')).toHaveText([/Pay rent/, /./, /./, /./]) // the task, then 3 of the 4 Vault items
  await expect(widget).not.toContainText('Water plants')

  await widget.getByTestId('dash-important-type').getByRole('button', { name: msg.search.types.vault_item }).click()
  await expect(widget.getByTestId('search-result')).toHaveCount(4)
  await widget.getByTestId('dash-important-type').getByRole('button', { name: msg.search.all }).click()
  await widget.getByTestId('dash-important-all').click()
  const search = page.getByRole('dialog', { name: msg.nav.search })
  await expect(search.getByRole('button', { name: msg.search.removeFilter(msg.search.important) })).toBeVisible()
  await expect(search.getByTestId('search-result')).toHaveCount(5)
})
