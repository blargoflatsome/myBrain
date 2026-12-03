import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Dashboard: Widgets (hide, move or pair any part, arranged on the page) and the Important widget.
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

test('Arrange turns the Dashboard into tiles: hide a part, move one with the keyboard, drag one beside another; each change is saved to my profile (SPEC §5 Widgets)', async ({ page }) => {
  await open(page)
  await expect(page.getByTestId('dash-important')).toBeVisible()
  await page.getByTestId('dash-arrange').click()
  const arrange = page.getByTestId('arrange-dashboard')
  await arrange.getByRole('switch', { name: m.show(m.widgets.important.name) }).uncheck()

  // Up next steps out of its pair, then up past the Chalkboard, by the arrow key on its handle.
  const handle = (id: keyof typeof m.widgets) => arrange.getByTestId(`arrange-${id}`).getByRole('button', { name: msg.routines.editor.drag(m.widgets[id].name) })
  await handle('upNext').focus()
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp')
  await expect(arrange.getByTestId('arrange-row').first().getByTestId('arrange-upNext')).toBeVisible()
  await expect(handle('upNext')).toBeFocused()
  await expect(arrange.getByTestId('arrange-status')).toHaveText(m.moved(m.widgets.upNext.name, 1, 6))

  // Trophies dragged: the drop grid shows where it can go; over Right on How past you did yesterday, it says so.
  // Tall enough that the tiles sit clear of the edges, where holding a tile scrolls the page.
  await page.setViewportSize({ width: 1280, height: 1400 })
  const from = (await handle('trophies').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y - 20, { steps: 4 })
  await expect(arrange.getByTestId('zone-left-favorites')).toHaveCount(0) // Favorite buckets' row is full
  const right = arrange.getByTestId('zone-right-yesterday')
  const spot = (await right.boundingBox())!
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2, { steps: 6 })
  await expect(right).toHaveText(m.zoneHere(m.widgets.trophies.name))
  await page.mouse.up()
  await expect(arrange.getByTestId('arrange-row').filter({ has: page.getByTestId('arrange-yesterday') }).getByTestId('arrange-trophies')).toBeVisible()
  await expect(arrange.getByTestId('arrange-status')).toHaveText(m.movedBeside(m.widgets.trophies.name, m.widgets.yesterday.name))

  await expect.poll(() => server.written('profiles').at(-1)?.dashboard_layout).toEqual(expect.arrayContaining([{ id: 'important', hidden: true, beside: true }, { id: 'trophies', beside: true }]))
  expect((server.written('profiles').at(-1)!.dashboard_layout as { id: string }[])[0]).toEqual({ id: 'upNext' })
  await page.getByTestId('dash-arrange').click() // Done
  await expect(page.getByTestId('dash-important')).toHaveCount(0)
  await expect(page.getByTestId('dash-hidden')).toContainText(m.hiddenCount(1))

  // Up next now comes before the chalkboard; the layout is kept on reload.
  await page.reload()
  expect((await page.getByTestId('up-next').boundingBox())!.y).toBeLessThan((await page.getByTestId('dash-top').boundingBox())!.y)

  // Reset brings everything back, saved as following the default, with Undo where the button was.
  await page.getByTestId('dash-hidden').getByRole('button', { name: m.arrange }).click()
  await expect(page.getByTestId('dash-arrange')).toBeFocused()
  await arrange.getByTestId('arrange-reset').click()
  await expect(arrange.getByTestId('undo-line')).toContainText(m.resetDone)
  await expect.poll(() => server.written('profiles').at(-1)?.dashboard_layout).toBeNull()
  await page.getByTestId('dash-arrange').click()
  await expect(page.getByTestId('dash-important')).toBeVisible()
})

test('tapping a tile’s handle shows its move buttons, which move it without dragging (SPEC §2 Sort by dragging)', { tag: '@phone' }, async ({ page }) => {
  await open(page)
  await page.getByTestId('dash-arrange').click()
  const arrange = page.getByTestId('arrange-dashboard')
  await arrange.getByTestId('arrange-trophies').getByRole('button', { name: msg.routines.editor.drag(m.widgets.trophies.name) }).click()
  await arrange.getByRole('group', { name: msg.routines.editor.moveGroup(m.widgets.trophies.name) }).getByRole('button', { name: msg.moveUp }).click()
  await expect(arrange.getByTestId('arrange-row').nth(3).getByTestId('arrange-trophies')).toBeVisible()
  await expect(arrange.getByTestId('arrange-status')).toHaveText(m.moved(m.widgets.trophies.name, 4, 5))
})

test('Up next and From the Vault sit side by side, and stack on a phone (SPEC §5 Widgets, Side by side)', { tag: '@phone' }, async ({ page }) => {
  server.seed('vault_items', [{ id: 'old', bucket_id: 'bucket-1', title: 'Try the ramen place', created_at: '2026-06-01T00:00:00Z' }])
  await open(page)
  const phone = page.viewportSize()!.width < 640
  // Both measured together: the chalkboard above can still be loading and push them down.
  const placing = async () => {
    const [u, v] = await Promise.all([page.getByTestId('up-next').boundingBox(), page.getByTestId('dash-from-vault').boundingBox()])
    if (!u || !v) return null
    return phone ? v.y >= u.y + u.height : v.y === u.y && v.x > u.x + u.width
  }
  await expect.poll(placing).toBe(true)
})

test('hiding the Chalkboard also takes Post It off Capture’s chips (SPEC §5 Widgets)', async ({ page }) => {
  await open(page)
  await page.getByTestId('dash-arrange').click()
  await page.getByTestId('arrange-dashboard').getByRole('switch', { name: m.show(m.widgets.chalkboard.name) }).uncheck()
  await page.getByTestId('dash-arrange').click()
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

  await expect(widget.getByTestId('dash-important-type')).toHaveCount(0) // folded behind the funnel
  await widget.getByTestId('dash-important-filter').click()
  await widget.getByTestId('dash-important-type').getByRole('button', { name: msg.search.types.vault_item }).click()
  await expect(widget.getByTestId('dash-important-filter')).toHaveAccessibleName(msg.dashboard.important.filterOn(msg.search.types.vault_item))
  await expect(widget.getByTestId('search-result')).toHaveCount(4)
  await widget.getByTestId('dash-important-type').getByRole('button', { name: msg.search.all }).click()
  await widget.getByTestId('dash-important-all').click()
  const search = page.getByRole('dialog', { name: msg.nav.search })
  await expect(search.getByRole('button', { name: msg.search.removeFilter(msg.search.important) })).toBeVisible()
  await expect(search.getByTestId('search-result')).toHaveCount(5)
})
