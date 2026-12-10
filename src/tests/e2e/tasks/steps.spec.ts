import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Tasks: Steps (the checklist in a task's notes). Break it down is in subtasks.spec.ts.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
const TID = 'aaaaaaaa-0000-4000-8000-000000000001'

const item = (text: string, done = false) =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked=""' : ''}><span></span></label><div><p>${text}</p></div></li>`
const CHECKLIST = `<ul data-type="taskList">${item('Buy paint', true)}${item('Tape the edges')}</ul>`

let server: FakeSupabase
async function open(page: Page, path: string) {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}
const lastTask = () => server.written('tasks').at(-1)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test('a task with steps shows how many are done; they open under the row to tick or add, and stay open (SPEC §5 Steps)', async ({ page }) => {
  server.seed('tasks', [{ id: TID, title: 'Paint the fence', notes: CHECKLIST, due_date: '2026-11-10', priority: 1, status: 'open', source: 'manual' }])
  await open(page, '/tasks')
  const steps = page.getByTestId('task-steps')
  await expect(steps).toContainText(msg.tasks.steps.count(1, 2))
  await steps.click()
  await page.getByRole('checkbox', { name: msg.tasks.steps.step('Tape the edges') }).click()
  await expect(steps).toContainText(msg.tasks.steps.count(2, 2))
  await expect.poll(() => lastTask()?.notes).toContain('data-checked="true"><label><input type="checkbox" checked=""><span></span></label><div><p>Tape the edges')

  await page.getByTestId('task-add-step').fill('Paint')
  await page.getByTestId('task-add-step').press('Enter')
  await expect(steps).toContainText(msg.tasks.steps.count(2, 3))
  await expect.poll(() => lastTask()?.notes).toContain('<p>Paint</p>')
  await page.reload()
  await expect(page.getByTestId('task-step')).toHaveCount(3)

  // Long typed text: a pasted link as a step fits at 320 px with no sideways scroll.
  await page.setViewportSize({ width: 320, height: 640 })
  await page.getByTestId('task-add-step').fill('https://example.com/a/really/long/link/that/someone/pasted/without/any/spaces/in/it/at/all?with=query&and=more')
  await page.getByTestId('task-add-step').press('Enter')
  await expect(page.getByTestId('task-step')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})
