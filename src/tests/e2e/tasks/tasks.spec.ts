import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'
import type { TaskRow } from '../../../sync/types'
import { taskRow } from '../../support/rows'

// Spec §3: time-dependent behaviour is tested with a controlled clock. Here: New York, Tue Nov 10 2026, 9:00 am.
test.use({ timezoneId: 'America/New_York' })
const NOW = new Date('2026-11-10T14:00:00Z')

let server: FakeSupabase

function task(id: string, title: string, due_date: string | null, extra: Partial<TaskRow> = {}) {
  return taskRow({ id, title, due_date, created_at: `2026-11-01T00:00:0${id.length}Z`, ...extra })
}

async function open(page: Page, time = NOW) {
  await page.clock.install({ time })
  await page.goto('/tasks')
}

// A task's row (not the Undo line a moved or deleted one leaves, SPEC §2 Undo in place).
/** SPEC §2 Adding looks alike: + New task opens the editor for the day (or Misc.) on screen. */
async function addTask(page: Page, title: string) {
  await page.getByTestId('new-task').click()
  const dialog = page.getByRole('dialog', { name: msg.tasks.editor.newHeading })
  await dialog.getByRole('textbox', { name: msg.tasks.editor.title }).fill(title)
  await dialog.getByRole('button', { name: msg.capture.save }).click()
}
const item = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title, hasNot: page.getByTestId('undo-button') })

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Tasks: the daily list', () => {
  test('today orders open tasks High, Medium, Low; High shows the Priority label (SPEC §5 High-priority tasks)', async ({ page }) => {
    server.seed('tasks', [
      task('a', 'water plants', '2026-11-10', { priority: 1 }),
      task('bb', 'pay rent', '2026-11-10', { priority: 3 }),
      task('ccc', 'email Sam', '2026-11-10', { priority: 2 }),
    ])
    await open(page)
    await expect(page.getByTestId('task-title')).toHaveText(['pay rent', 'email Sam', 'water plants'])
    await expect(page.getByTestId('task-priority')).toHaveText([msg.habits.priorityBadge, msg.tasks.priority.medium, msg.tasks.priority.low])
  })

  test('completing a task crosses it off and moves it below open tasks', async ({ page }) => {
    server.seed('tasks', [task('a', 'first', '2026-11-10', { priority: 3 }), task('bb', 'second', '2026-11-10')])
    await open(page)
    await page.getByRole('button', { name: msg.tasks.crossOff('first') }).click()
    await expect(page.getByTestId('task-title')).toHaveText(['second', 'first'])
    await expect(item(page, 'first').getByTestId('task-title')).toHaveClass(/line-through/)
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', status: 'done' })
  })
})

test.describe('Spec §5 Tasks: one line at a time', () => {
  test('only one line sits above the list: the past-you line today, the intro in Undated', async ({ page }) => {
    server.seed('tasks', [task('a', 'pay rent', '2026-11-10'), task('bb', 'someday', null)])
    await open(page)
    await expect(page.getByTestId('tasks-line')).toHaveText(msg.tasks.pastYouToday)
    await expect(page.getByTestId('tasks-intro')).toHaveCount(0)
    await page.getByRole('tab', { name: msg.tasks.undatedHeading }).click()
    await expect(page.getByTestId('tasks-line')).toHaveText(msg.tasks.intro)
  })
})

test.describe('Spec §5 Tasks: carry-over', () => {
  test('a task not done by midnight carries over to today in red text', async ({ page }) => {
    server.seed('tasks', [task('a', 'call bank', '2026-11-09'), task('bb', 'fresh', '2026-11-10')])
    await open(page)
    await expect(item(page, 'call bank').getByTestId('task-title')).toHaveClass(/text-carried/)
    await expect(item(page, 'fresh').getByTestId('task-title')).not.toHaveClass(/text-carried/)
    await expect(item(page, 'call bank')).toContainText(msg.tasks.carriedOnce)
    await expect(item(page, 'call bank').getByRole('button', { name: msg.tasks.cancel })).toHaveCount(0)
  })

  test('carried over a second time: Cancel task appears; Cancel removes it but keeps history', async ({ page }) => {
    server.seed('tasks', [task('a', 'clean garage', '2026-11-08')])
    await open(page)
    const row = item(page, 'clean garage')
    await expect(row).toContainText(msg.tasks.carriedMany(2))
    await row.getByRole('button', { name: msg.tasks.cancel }).click()
    await expect(row).toHaveCount(0)
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', status: 'cancelled', deleted_at: null })
  })

  for (const [button, dueDate] of [[msg.tasks.moveTomorrow, '2026-11-11'], [msg.tasks.moveUndated, null]] as const) {
    test(`carried over a second time: ${button} moves it in one tap, and Undo puts it back`, async ({ page }) => {
      server.seed('tasks', [task('a', 'clean garage', '2026-11-08')])
      await open(page)
      await item(page, 'clean garage').getByRole('button', { name: button, exact: true }).click()
      await expect(item(page, 'clean garage')).toHaveCount(0)
      await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', due_date: dueDate, status: 'open' })
      await page.getByRole('button', { name: msg.undo.undo, exact: true }).click()
      await expect(item(page, 'clean garage')).toContainText(msg.tasks.carriedMany(2))
      await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 'a', due_date: '2026-11-08' })
    })
  }

  test('editing makes it easier: moving it to today clears the carry-over', async ({ page }) => {
    server.seed('tasks', [task('a', 'clean garage', '2026-11-08')])
    await open(page)
    await item(page, 'clean garage').getByTestId('task-title').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await dialog.getByLabel(msg.tasks.editor.title).fill('clean one shelf')
    await dialog.getByLabel(msg.capture.taskDateLabel).fill('2026-11-10')
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect(item(page, 'clean one shelf').getByTestId('task-title')).not.toHaveClass(/text-carried/)
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ title: 'clean one shelf', due_date: '2026-11-10' })
  })

  test('the list rolls over at midnight while the app stays open', async ({ page }) => {
    server.seed('tasks', [task('a', 'finish essay', '2026-11-10')])
    await open(page, new Date('2026-11-11T04:59:00Z')) // 11:59 pm New York
    await expect(item(page, 'finish essay').getByTestId('task-title')).not.toHaveClass(/text-carried/)
    await page.clock.runFor(2 * 60_000) // past midnight
    await expect(item(page, 'finish essay').getByTestId('task-title')).toHaveClass(/text-carried/)
    await expect(item(page, 'finish essay')).toContainText(msg.tasks.carriedOnce)
  })

  test('the app was closed for days: carry-over is still counted from the dates', async ({ page }) => {
    server.seed('tasks', [task('a', 'renew license', '2026-11-03')])
    await open(page)
    await expect(item(page, 'renew license')).toContainText(msg.tasks.carriedMany(7))
  })
})

test.describe('Spec §5 Tasks: scheduling and the Undated list', () => {
  test('a task can be scheduled for a future day and shows only on that day', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: msg.tasks.day.next }).click()
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(msg.tasks.day.tomorrow)
    await addTask(page, 'pick up dry cleaning')
    await expect(item(page, 'pick up dry cleaning')).toBeVisible()
    await expect.poll(() => server.written('tasks')[0]).toMatchObject({ due_date: '2026-11-11', source: 'manual', priority: 1 })

    await page.getByTestId('tasks-today').click()
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(msg.tasks.todayHeading)
    await expect(item(page, 'pick up dry cleaning')).toHaveCount(0)
  })

  test('undated tasks live in Undated, never carry over, and default to Low', async ({ page }) => {
    server.seed('tasks', [task('a', 'someday: learn piano', null)])
    await open(page)
    await expect(item(page, 'someday: learn piano')).toHaveCount(0)
    await page.getByRole('tab', { name: msg.tasks.undatedHeading }).click()
    await expect(item(page, 'someday: learn piano').getByTestId('task-title')).not.toHaveClass(/text-carried/)
    await addTask(page, 'fix bike')
    await expect(item(page, 'fix bike').getByTestId('task-priority')).toHaveText(msg.tasks.priority.low)
    await expect.poll(() => server.written('tasks')[0]).toMatchObject({ title: 'fix bike', due_date: null })
  })

  test('priority can be changed in Edit and changes the order', async ({ page }) => {
    server.seed('tasks', [task('a', 'first', '2026-11-10', { priority: 2 }), task('bb', 'second', '2026-11-10')])
    await open(page)
    await page.getByRole('button', { name: /^second/ }).click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await dialog.getByRole('button', { name: msg.tasks.priority.high }).click()
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect(page.getByTestId('task-title')).toHaveText(['second', 'first'])
  })

  // SPEC §5 Forms, When a save is refused: every editor says why, in its own words (not the browser's pop-up).
  for (const [what, typed] of [['empty', ''], ['only spaces', '   ']] as const) {
    test(`a title that is ${what} is refused beside the title box`, async ({ page }) => {
      server.seed('tasks', [task('a', 'first', '2026-11-10')])
      await open(page)
      await page.getByRole('button', { name: /^first/ }).click()
      const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
      const title = dialog.getByLabel(msg.tasks.editor.title)
      await title.fill(typed)
      await dialog.getByRole('button', { name: msg.capture.save }).click()
      await expect(title).toHaveAccessibleDescription(msg.forms.titleNeeded)
      expect(server.written('tasks')).toHaveLength(0)
    })
  }
})

test.describe('Spec §5 Tasks, Due by', () => {
  test('a deadline is set in the task window, and an overdue task stays on Today marked overdue', async ({ page }) => {
    server.seed('tasks', [task('a', 'renew passport', null, { due_by: '2026-11-08' })])
    await open(page)
    await expect(item(page, 'renew passport').getByTestId('task-deadline')).toContainText(msg.tasks.deadline.overdue('Sun, Nov 8'))
    await page.getByTestId('new-task').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.newHeading })
    await dialog.getByRole('textbox', { name: msg.tasks.editor.title }).fill('file taxes')
    await expect(dialog.getByTestId('task-warn-days')).toHaveCount(0)
    await dialog.getByLabel(msg.tasks.deadline.label).fill('2026-11-20')
    await dialog.getByTestId('task-warn-days').getByRole('button', { name: msg.tasks.deadline.warn(7) }).click()
    await dialog.getByRole('button', { name: msg.tasks.editor.save }).click()
    await expect(item(page, 'file taxes').getByTestId('task-deadline')).toHaveText(msg.tasks.deadline.dueBy('Fri, Nov 20'))
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ title: 'file taxes', due_date: '2026-11-10', due_by: '2026-11-20', due_by_warn_days: 7 })
  })
})
