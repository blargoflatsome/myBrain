import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Dashboard, Daily Quest: one pick a day, saved so every device shows the same; Done; an empty pool.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
let server: FakeSupabase
const m = msg.dashboard.dailyQuest

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.clock.install({ time: NOW })
})

test('the first visit of the day picks one from the pool and saves it for the day; Done marks it done (SPEC §5 Dashboard)', async ({ page }) => {
  server.seed('quests', [{ id: 'q1', title: 'Build a birdhouse', status: 'open', times_picked: 0 }])
  await page.goto('/')
  const widget = page.getByTestId('dash-daily-quest')
  await expect(widget.getByTestId('daily-quest-title')).toHaveText('Build a birdhouse')
  await expect.poll(() => server.written('daily_quests').at(-1)).toMatchObject({ date: '2026-11-10', kind: 'quest', item_id: 'q1' })
  // Being picked for the day isn't a pick of the quest; doing it is.
  expect(server.written('quests')).toHaveLength(0)
  await widget.getByTestId('daily-quest-done').click()
  await expect(widget.getByTestId('daily-quest-done-line')).toBeVisible()
  await expect.poll(() => server.written('quests').at(-1)).toMatchObject({ id: 'q1', times_picked: 1 })
})

test('a pick already saved for the day is shown, not replaced; a sub-task shows with its Parent Task and its one-step line', async ({ page }) => {
  const base = { due_date: null, status: 'open', source: 'manual', priority: 1 }
  server.seed('quests', [{ id: 'q1', title: 'Build a birdhouse', status: 'open', times_picked: 0 }])
  server.seed('tasks', [
    { ...base, id: 'p', title: 'Clear the garage' },
    { ...base, id: 's', title: 'Sort the paint cans', parent_id: 'p', include_in_quests: true },
  ])
  server.seed('daily_quests', [{ id: '11111111-1111-4111-8111-20261110da17', date: '2026-11-10', kind: 'sub_task', item_id: 's' }])
  await page.goto('/')
  const widget = page.getByTestId('dash-daily-quest')
  await expect(widget.getByTestId('daily-quest-title')).toHaveText('Sort the paint cans')
  await expect(widget.getByTestId('daily-quest-step')).toHaveText(m.stepLine)
  await expect(widget).toContainText('Clear the garage')
  expect(server.written('daily_quests')).toHaveLength(0)
})

test('with nothing in the pool it offers to create a quest', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('dash-daily-quest').getByRole('link', { name: m.create }).click()
  await expect(page).toHaveURL(/\/quests/)
  await expect(page.getByRole('dialog')).toBeVisible()
})
