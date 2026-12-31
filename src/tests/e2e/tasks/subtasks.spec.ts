import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

// SPEC §5 Tasks, Sub-tasks: the Parent Task's page, the sub-task's page, the lists and Break it down.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z')
const DAY = '2026-11-10'
const P = 'aaaaaaaa-0000-4000-8000-000000000001'
const S = (n: number) => `bbbbbbbb-0000-4000-8000-00000000000${n}`
const LONG_WORD = 'https://example.com/a/really/long/link/that/someone/pasted/without/any/spaces/in/it/at/all?with=query&and=more'

const parent = (over: Record<string, unknown> = {}) => ({ id: P, title: 'Paint the room', notes: null, due_date: null, priority: 1, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:00Z', ...over })
const step = (n: number, title: string, over: Record<string, unknown> = {}) => ({
  id: S(n), title, notes: null, due_date: null, priority: 1, status: 'open', source: 'manual', parent_id: P, sort_order: n - 1, created_at: `2026-11-01T00:00:0${n}Z`, ...over,
})
const doneStep = (n: number, title: string, at: string) => step(n, title, { status: 'done', completed_at: at })
const item = (text: string, done = false) =>
  `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked=""' : ''}><span></span></label><div><p>${text}</p></div></li>`

let server: FakeSupabase
async function open(page: Page, path: string) {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}
const written = (id: string) => server.written('tasks').filter((t) => t.id === id).at(-1)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Sub-tasks: steps typed in the task editor', () => {
  test('a new task’s steps are typed one per line (Enter starts the next) and saved with it, in order', async ({ page }) => {
    await open(page, '/tasks')
    await page.getByRole('button', { name: msg.tasks.newTask }).click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.newHeading })
    await dialog.getByLabel(msg.tasks.editor.title).fill('Paint the room')
    await dialog.getByRole('button', { name: msg.tasks.subtasks.addStepRow }).click()
    await dialog.getByLabel(msg.tasks.subtasks.stepLabel(1), { exact: true }).fill('Buy paint')
    await dialog.getByLabel(msg.tasks.subtasks.stepLabel(1), { exact: true }).press('Enter')
    await expect(dialog.getByLabel(msg.tasks.subtasks.stepLabel(2), { exact: true })).toBeFocused()
    await page.keyboard.type('Tape the edges')
    await dialog.getByRole('button', { name: msg.tasks.editor.save }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(() => {
      const task = server.written('tasks').find((t) => t.title === 'Paint the room')
      return server.written('tasks').filter((t) => task && t.parent_id === task.id).map((t) => t.title)
    }).toEqual(['Buy paint', 'Tape the edges'])
  })
})

test.describe('Spec §5 Sub-tasks: the Parent Task’s page', () => {
  test('lists steps in my order with the completed ones crossed out at the bottom; the circle crosses a step off and back, keeping focus; Move down and Add a step (Enter) save', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'Buy paint'), step(2, 'Tape the edges'), doneStep(3, 'Move the couch', '2026-11-09T12:00:00Z')])
    await open(page, `/tasks/${P}`)
    await expect(page.getByTestId('step-title')).toHaveText(['Buy paint', 'Tape the edges', 'Move the couch'])
    await expect(page.getByTestId('done-steps').getByTestId('step-title')).toHaveCSS('text-decoration-line', 'line-through')

    // From the keyboard: focus follows the circle to the row's new place.
    await page.getByRole('button', { name: msg.tasks.crossOff('Buy paint') }).press('Enter')
    await expect(page.getByTestId('done-steps').getByTestId('step-title')).toHaveText(['Move the couch', 'Buy paint'])
    await expect(page.getByRole('button', { name: msg.tasks.uncross('Buy paint') })).toBeFocused()
    await expect.poll(() => written(S(1))?.status).toBe('done')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('open-steps').getByTestId('step-title')).toHaveText(['Buy paint', 'Tape the edges'])
    await expect(page.getByRole('button', { name: msg.tasks.crossOff('Buy paint') })).toBeFocused()
    await expect.poll(() => written(S(1))?.status).toBe('open')

    await page.getByRole('button', { name: msg.tasks.subtasks.drag('Buy paint') }).click()
    await page.getByRole('button', { name: new RegExp(msg.moveDown) }).click()
    await expect(page.getByTestId('step-title')).toHaveText(['Tape the edges', 'Buy paint', 'Move the couch'])
    await expect.poll(() => [written(S(1))?.sort_order, written(S(2))?.sort_order]).toEqual([1, 0])

    await page.getByTestId('add-step').fill('Roll the walls')
    await page.getByTestId('add-step').press('Enter')
    await expect(page.getByTestId('step-title').filter({ hasText: 'Roll the walls' })).toBeVisible()
    await expect.poll(() => server.written('tasks').find((t) => t.title === 'Roll the walls')).toMatchObject({ parent_id: P, status: 'open', due_date: null })
  })

  test('the trash can asks "Delete this step?" with no Undo; Keep it changes nothing', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'Buy paint')])
    await open(page, `/tasks/${P}`)
    await page.getByRole('button', { name: msg.tasks.subtasks.deleteLabel('Buy paint') }).click()
    const dialog = page.getByRole('alertdialog', { name: msg.tasks.subtasks.confirmDelete.heading })
    await dialog.getByRole('button', { name: msg.tasks.subtasks.confirmDelete.keep }).click()
    await expect(page.getByTestId('step-title')).toHaveText(['Buy paint'])
    await page.getByRole('button', { name: msg.tasks.subtasks.deleteLabel('Buy paint') }).click()
    await dialog.getByRole('button', { name: msg.tasks.subtasks.confirmDelete.confirm }).click()
    await expect(page.getByTestId('step-title')).toHaveText([])
    await expect(page.getByTestId('undo-line')).toHaveCount(0)
    await expect.poll(() => written(S(1))?.deleted_at).toBeTruthy()
  })

  test('with 20 steps the Add a step box says why it stops', async ({ page }) => {
    server.seed('tasks', [parent(), ...Array.from({ length: 20 }, (_, i) => step(i + 1 > 9 ? 9 : i + 1, `step ${i}`, { id: `cccccccc-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, sort_order: i }))])
    await open(page, `/tasks/${P}`)
    await expect(page.getByTestId('add-step')).toBeDisabled()
    await expect(page.getByTestId('add-step-note')).toContainText(msg.tasks.subtasks.full)
  })

  test('Complete asks "Complete this and its N open steps?"; Delete says how many steps go; both mark the steps (SPEC §5 Sub-tasks)', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'Buy paint'), step(2, 'Tape the edges'), doneStep(3, 'Move the couch', '2026-11-09T12:00:00Z')])
    await open(page, `/tasks/${P}`)
    await page.getByTestId('task-complete').click()
    await page.getByRole('alertdialog', { name: msg.tasks.subtasks.confirmComplete.heading(2) }).getByRole('button', { name: msg.tasks.subtasks.confirmComplete.confirm }).click()
    await expect.poll(() => written(P)?.status).toBe('done')
    await expect.poll(() => [written(S(1)), written(S(2))].map((t) => [t?.status, t?.completed_with_parent])).toEqual([['done', true], ['done', true]])
    expect(written(S(3))?.completed_with_parent ?? false).toBe(false)

    await page.getByTestId('task-edit').click()
    await page.getByRole('dialog').getByRole('button', { name: msg.tasks.editor.delete }).click()
    await expect(page.getByRole('alertdialog', { name: msg.tasks.subtasks.confirmDeleteParent.heading(3) })).toBeVisible()
  })

  test('finishing the last step never completes the task; it asks, and a long pasted link fits at 320 px', async ({ page }) => {
    server.seed('tasks', [parent(), doneStep(1, 'Buy paint', '2026-11-09T12:00:00Z'), step(2, LONG_WORD)])
    await open(page, `/steps/${S(2)}`)
    await page.getByTestId('step-complete').click()
    await expect(page).toHaveURL(new RegExp(`/tasks/${P}$`))
    await expect(page.getByTestId('all-steps-done')).toContainText(msg.tasks.subtasks.allDone)
    expect(written(P)?.status ?? 'open').toBe('open')
    await page.setViewportSize({ width: 320, height: 640 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
})

test.describe('Spec §5 Sub-tasks: the sub-task’s page', () => {
  test('Prev and Next step through the open steps and stop at the ends; Complete goes back to the parent', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'First'), step(2, 'Second'), doneStep(3, 'Skipped over', '2026-11-09T12:00:00Z'), step(4, 'Last')])
    await open(page, `/steps/${S(1)}`)
    await expect(page.getByTestId('step-back')).toContainText('Paint the room')
    await expect(page.getByTestId('step-prev')).toBeDisabled()
    await page.getByTestId('step-next').click()
    await expect(page.getByLabel(msg.tasks.editor.title)).toHaveValue('Second')
    await page.getByTestId('step-next').click()
    await expect(page.getByLabel(msg.tasks.editor.title)).toHaveValue('Last')
    await expect(page.getByTestId('step-next')).toBeDisabled()

    await page.getByTestId('step-prev').click()
    await page.getByTestId('step-prev').click()
    await page.getByTestId('step-complete').click()
    await expect(page).toHaveURL(new RegExp(`/tasks/${P}$`))
    await expect.poll(() => written(S(1))).toMatchObject({ status: 'done', completed_with_parent: false })
  })

  test('has no priority, repeat or Cancel; the reminder shows only for a High parent with a date', async ({ page }) => {
    server.seed('tasks', [parent({ priority: 3 }), step(1, 'Buy paint')])
    await open(page, `/steps/${S(1)}`)
    await expect(page.getByTestId('task-reminder')).toHaveCount(0)
    await expect(page.getByRole('group', { name: msg.tasks.priorityLabel })).toHaveCount(0)
    await page.getByLabel(msg.capture.taskDateLabel).fill('11/12/2026')
    await expect(page.getByTestId('task-reminder')).toBeVisible()
    await expect.poll(() => written(S(1))).toMatchObject({ due_date: '2026-11-12', parent_id: P })
  })

  test('saves itself a moment after I stop typing; an emptied title isn’t saved and says why without taking focus', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'Buy paint')])
    await open(page, `/steps/${S(1)}`)
    const title = page.getByLabel(msg.tasks.editor.title)
    await title.fill('Buy blue paint')
    await expect(page.getByTestId('step-saved')).toHaveText(msg.tasks.subtasks.saved)
    await expect.poll(() => written(S(1))?.title).toBe('Buy blue paint')

    await title.fill('')
    await page.getByLabel(msg.capture.taskDateLabel).click()
    await expect(page.getByText(msg.forms.titleNeeded)).toBeVisible()
    await expect(page.getByLabel(msg.capture.taskDateLabel)).toBeFocused()
    expect(written(S(1))?.title).toBe('Buy blue paint')
  })

  test('Mark Incomplete reopens the step, and its parent when the parent was done', async ({ page }) => {
    server.seed('tasks', [parent({ status: 'done', completed_at: '2026-11-10T13:00:00Z' }), doneStep(1, 'Buy paint', '2026-11-10T13:00:00Z')])
    await open(page, `/steps/${S(1)}`)
    await page.getByTestId('step-reopen').click()
    await expect.poll(() => [written(S(1))?.status, written(P)?.status]).toEqual(['open', 'open'])
  })

  test('a step cancelled with its parent has no Mark Incomplete (nothing could reopen it)', async ({ page }) => {
    server.seed('tasks', [parent({ status: 'cancelled' }), step(1, 'Buy paint', { status: 'cancelled' })])
    await open(page, `/steps/${S(1)}`)
    await expect(page.getByLabel(msg.tasks.editor.title)).toHaveValue('Buy paint')
    await expect(page.getByTestId('step-reopen')).toHaveCount(0)
  })
})

test.describe('Spec §5 Sub-tasks: on the lists', () => {
  test('a Parent Task shows "2 of 5 steps" and opens its page; a scheduled sub-task shows its parent’s name, with no trash can or Cancel', async ({ page }) => {
    server.seed('tasks', [
      parent({ due_date: DAY }),
      doneStep(1, 'a', '2026-11-09T12:00:00Z'), doneStep(2, 'b', '2026-11-09T13:00:00Z'), step(3, 'c'), step(4, 'd'), step(5, 'Buy paint', { due_date: '2026-11-07' }),
    ])
    await open(page, '/tasks')
    await expect(page.getByTestId(`task-${P}`).getByTestId('task-step-count')).toContainText(msg.tasks.steps.count(2, 5))
    // Undated steps stay in their parent; the dated one is a row of its own, carried over (muted terracotta) with Tomorrow and Misc.
    await expect(page.getByTestId('task-title')).toHaveCount(2)
    const row = page.getByTestId(`task-${S(5)}`)
    await expect(row.getByTestId('task-parent')).toHaveText('Paint the room')
    await expect(row.getByTestId('row-delete')).toHaveCount(0)
    await page.getByTestId(`task-${P}`).getByTestId('task-title').click()
    await expect(page).toHaveURL(new RegExp(`/tasks/${P}$`))
  })

  test('the Calendar shows a scheduled sub-task with its Parent Task’s name beneath, and opens it on its own page to edit', async ({ page }) => {
    server.seed('tasks', [parent(), step(1, 'Buy paint', { due_date: DAY })])
    await open(page, '/calendar')
    await page.locator('.cal-wrap').getByText('Buy paint').click()
    const dialog = page.getByTestId('calendar-item')
    await expect(dialog.getByTestId('calendar-item-parent')).toContainText('Paint the room')
    await expect(page.locator('.cal-wrap').getByText('Paint the room')).toBeVisible()
    await dialog.getByRole('button', { name: msg.calendar.view.edit }).click()
    await expect(page).toHaveURL(new RegExp(`/steps/${S(1)}$`))
  })

  test('crossing off a Parent Task asks first and counts every step; crossing off a step never completes its parent', async ({ page }) => {
    server.seed('tasks', [parent({ due_date: DAY }), step(1, 'Buy paint', { due_date: DAY }), step(2, 'Tape the edges')])
    await open(page, '/tasks')
    await page.getByTestId(`task-${S(1)}`).getByTestId('task-toggle').click()
    await expect.poll(() => written(S(1))?.status).toBe('done')
    expect(written(P)?.status ?? 'open').toBe('open')
    await page.getByTestId(`task-${P}`).getByTestId('task-toggle').click()
    await page.getByRole('alertdialog', { name: msg.tasks.subtasks.confirmComplete.heading(1) }).getByRole('button', { name: msg.tasks.subtasks.confirmComplete.confirm }).click()
    await expect.poll(() => [written(P)?.status, written(S(2))?.status]).toEqual(['done', 'done'])
  })

  test('a Parent Task due by today: its alert opens its page, and Do it in Up next asks before completing its steps', async ({ page }) => {
    server.seed('tasks', [parent({ due_by: DAY, due_by_set_at: '2026-11-10T14:00:00Z' }), step(1, 'Buy paint')])
    await open(page, `/tasks?task=${P}`)
    await expect(page).toHaveURL(new RegExp(`${P}$`))
    await expect(page.getByText('Buy paint')).toBeVisible()
    await page.goto('/')
    // Until my tasks load, the button offers a quest instead.
    await expect(page.getByTestId('up-next-title')).toHaveText('Paint the room')
    await page.getByTestId('up-next-do').click()
    await expect(page.getByRole('alertdialog', { name: msg.tasks.subtasks.confirmComplete.heading(1) })).toBeVisible()
    expect(written(P)?.status ?? 'open').toBe('open')
  })
})

test.describe('Spec §5 Sub-tasks: Break it down', () => {
  test('only with no steps and a checklist; asks "Turn N checklist items into steps?", ticked ones become done, the checklist leaves the notes', async ({ page }) => {
    server.seed('tasks', [parent({ due_date: DAY, notes: `<p>Plan</p><ul data-type="taskList">${item('Buy paint', true)}${item('Tape the edges')}</ul>` })])
    await open(page, '/tasks')
    await page.getByTestId(`task-${P}`).getByTestId('task-break-down').click()
    await page.getByRole('alertdialog', { name: msg.tasks.breakConfirm.heading(2) }).getByRole('button', { name: msg.tasks.breakConfirm.confirm }).click()
    await expect.poll(() => server.written('tasks').filter((t) => t.parent_id === P).map((t) => [t.title, t.status]).sort()).toEqual([['Buy paint', 'done'], ['Tape the edges', 'open']])
    await expect.poll(() => written(P)?.notes).not.toContain('taskItem')
    await expect(page.getByTestId(`task-${P}`).getByTestId('task-step-count')).toContainText(msg.tasks.steps.count(1, 2))
    await expect(page.getByTestId('task-break-down')).toHaveCount(0)
  })
})
