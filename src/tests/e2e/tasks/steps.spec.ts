import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Tasks: Steps (the checklist in a task's notes), Break it down into a linked routine, Group Undated by tag.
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

test('Break it down makes a run-anytime routine from the open steps, linked both ways; finishing it offers to cross the task off (SPEC §5 Break it down)', async ({ page }) => {
  server.seed('tasks', [{ id: TID, title: 'Clean the garage', notes: CHECKLIST, due_date: '2026-11-10', priority: 1, status: 'open', source: 'manual' }])
  await open(page, '/tasks')
  await page.getByRole('button', { name: /^Clean the garage/ }).click()
  await page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByTestId('task-break-down').click()

  const editor = page.getByTestId('routine-form')
  await expect(editor.getByLabel(msg.routines.editor.title)).toHaveValue('Clean the garage')
  await expect(editor.getByTestId('routine-step-row')).toHaveCount(1) // Buy paint was done already
  await expect(editor.getByTestId('routine-editor-task')).toContainText(msg.routines.fromTask('Clean the garage'))
  await editor.getByRole('button', { name: msg.routines.editor.save }).click()
  await expect.poll(() => server.written('routines').at(-1)).toMatchObject({ title: 'Clean the garage', task_id: TID, weekdays: null })
  await expect.poll(() => server.written('routine_steps').at(-1)).toMatchObject({ title: 'Tape the edges' })

  const row = page.locator('[data-testid^="routine-"]').filter({ has: page.getByTestId('routine-task') })
  await expect(row.getByTestId('routine-task')).toContainText(msg.routines.fromTask('Clean the garage'))
  await row.getByRole('link', { name: /Start/ }).click()
  await page.getByRole('button', { name: msg.routines.run.completed }).click()
  await page.getByTestId('routine-cross-off').getByRole('button', { name: msg.routines.crossItOff }).click()
  await expect.poll(() => lastTask()).toMatchObject({ id: TID, status: 'done' })

  await page.goto('/tasks')
  await expect(page.getByTestId('task-routine')).toContainText(msg.tasks.routineLine('Clean the garage'))
})

test('Group by tag splits the Undated list into sections that fold; a task with two tags is in both (SPEC §5 Group Undated by tag)', async ({ page }) => {
  const titles = ['Fix roof', 'Mow lawn', 'Buy milk', 'Call mom', 'Read book', 'Wash car']
  server.seed('tasks', titles.map((title, i) => ({ id: `aaaaaaaa-0000-4000-8000-00000000001${i}`, title, due_date: null, priority: 1, status: 'open', source: 'manual' })))
  server.seed('tags', [{ id: 'tag-house', name: 'house' }, { id: 'tag-weekend', name: 'weekend' }])
  server.seed('item_tags', [
    { id: 'l1', tag_id: 'tag-house', item_type: 'task', item_id: 'aaaaaaaa-0000-4000-8000-000000000010' },
    { id: 'l2', tag_id: 'tag-weekend', item_type: 'task', item_id: 'aaaaaaaa-0000-4000-8000-000000000010' },
    { id: 'l3', tag_id: 'tag-house', item_type: 'task', item_id: 'aaaaaaaa-0000-4000-8000-000000000011' },
  ])
  await open(page, '/tasks')
  await page.getByRole('tab', { name: msg.tasks.undatedHeading }).click()
  await page.getByTestId('group-by-tag').click()
  await expect(page.getByTestId('tag-group-tag-house').getByTestId('task-title')).toHaveText(['Fix roof', 'Mow lawn'])
  await expect(page.getByTestId('tag-group-tag-weekend').getByTestId('task-title')).toHaveText(['Fix roof'])
  await expect(page.getByTestId('tag-group-none').getByTestId('task-title')).toHaveCount(4)

  await page.getByRole('button', { name: msg.tasks.groupHeading('#house', 2) }).click()
  await expect(page.getByTestId('tag-group-tag-house').getByTestId('task-title').first()).toBeHidden()
  await page.reload()
  await page.getByRole('tab', { name: msg.tasks.undatedHeading }).click()
  await expect(page.getByRole('button', { name: msg.tasks.groupHeading('#house', 2) })).toHaveAttribute('aria-expanded', 'false')
})
