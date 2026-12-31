import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { expectFocused } from '../support/focus'
import { expectPath, goTo } from '../support/nav'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'
import type { TaskRow } from '../../../sync/types'
import { questRow, taskRow } from '../../support/rows'

// SPEC §2 Calm by design and Confirm before impact; undo for the rest. New York, Tue Nov 10 2026, 9:20 am.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:20:00Z')
const DAY = '2026-11-10'
const LONG_LINE = 'Remember to call the insurance company about the claim from the car accident last spring before Friday'
let server: FakeSupabase

async function open(page: Page, path: string) {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}
const bar = (page: Page) => page.getByTestId('undo-line')
const undoButton = (page: Page) => bar(page).getByRole('button', { name: msg.undo.undo })
const quest = (id: string, title: string) => questRow({ id, title })
const task = (id: string, title: string, extra: Partial<TaskRow> = {}) => taskRow({ id, title, due_date: DAY, created_at: '2026-11-01T00:00:01Z', ...extra })

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §2: one thing goes straight away, with Undo', () => {
  test('deleting a quest needs no confirmation; Undo brings it back', async ({ page }) => {
    server.seed('quests', [quest('q1', LONG_LINE)])
    await open(page, '/quests')
    await page.getByRole('button', { name: msg.quests.deleteLabel(LONG_LINE) }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.getByTestId('quest-title')).toHaveCount(0)
    await expect(bar(page).getByTestId('undo-message')).toHaveText(`Deleted "${LONG_LINE}"`)
    await page.setViewportSize({ width: 320, height: 700 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await undoButton(page).click()
    await expect(page.getByTestId('quest-title')).toHaveText([LONG_LINE])
    await expect.poll(() => server.written('quests').at(-1)).toMatchObject({ id: 'q1', deleted_at: null })
  })

  test('SPEC §2 Confirm before impact: deleting a task (long title, 320 px) asks first; Keep it leaves it, Delete removes it with no Undo line', async ({ page }) => {
    server.seed('tasks', [task('t1', LONG_LINE)])
    await open(page, '/tasks')
    await page.setViewportSize({ width: 320, height: 700 })
    await page.getByTestId('task-title').click()
    await page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByRole('button', { name: msg.tasks.editor.delete }).click()
    const confirm = page.getByRole('alertdialog', { name: msg.tasks.confirmDelete.heading })
    await expect(confirm).toContainText(LONG_LINE)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await confirm.getByRole('button', { name: msg.tasks.confirmDelete.keep }).click()
    await expect(page.getByTestId('task-title')).toHaveText([LONG_LINE])
    expect(server.written('tasks').at(-1)?.deleted_at ?? null).toBeNull()

    await page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByRole('button', { name: msg.tasks.editor.delete }).click()
    await confirm.getByRole('button', { name: msg.tasks.confirmDelete.confirm }).click()
    await expect(page.getByTestId('task-title')).toHaveCount(0)
    await expect(bar(page)).toHaveCount(0)
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 't1', deleted_at: expect.any(String) })
  })

  test('SPEC §2 Undo in place: no timer; the line stays until I leave the page', async ({ page }) => {
    server.seed('quests', [quest('q1', 'pay rent')])
    await open(page, '/quests')
    await page.getByRole('button', { name: msg.quests.deleteLabel('pay rent') }).click()
    await page.clock.runFor(60_000)
    await expect(undoButton(page)).toBeVisible()
    await goTo(page, msg.nav.journal)
    // Journal loads its page code on first visit; going on before it arrives would never leave Tasks.
    await expectPath(page, '/journal')
    await goTo(page, msg.nav.home)
    await expect(page.getByRole('heading', { name: msg.nav.home, level: 1 })).toBeVisible()
    await expect(bar(page)).toHaveCount(0)
  })

  test('SPEC §2 Undo in place: the line stands where the row was and its Undo takes focus; after Undo, focus is on the row brought back', async ({ page }) => {
    server.seed('quests', [quest('q1', 'pay rent'), quest('q2', 'buy milk'), quest('q3', 'call mum')])
    await open(page, '/quests')
    await page.getByRole('button', { name: msg.quests.deleteLabel('buy milk') }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('li').filter({ has: page.getByTestId('quest-title') }).or(bar(page))).toHaveText([/buy milk/, /call mum/, /pay rent/])
    await expectFocused(undoButton(page))
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('quest-title')).toHaveText(['buy milk', 'call mum', 'pay rent'])
  })

  test('SPEC §2 Undo in place: each delete keeps its own Undo', async ({ page }) => {
    server.seed('quests', [quest('q1', 'pay rent'), quest('q2', 'buy milk')])
    await open(page, '/quests')
    await page.getByRole('button', { name: msg.quests.deleteLabel('pay rent') }).click()
    await page.getByRole('button', { name: msg.quests.deleteLabel('buy milk') }).click()
    await expect(bar(page).getByTestId('undo-message')).toHaveText([msg.undo.deleted('pay rent'), msg.undo.deleted('buy milk')])
    await bar(page).filter({ hasText: 'pay rent' }).getByRole('button', { name: msg.undo.undo }).click()
    await expect(page.getByTestId('quest-title')).toHaveText(['pay rent'])
    await expect(bar(page).getByTestId('undo-message')).toHaveText([msg.undo.deleted('buy milk')])
  })

  test('Clear crossed-off can be undone', async ({ page }) => {
    server.seed('tasks', [task('t1', 'pay rent', { status: 'done', completed_at: '2026-11-10T14:00:00Z' })])
    await open(page, '/tasks')
    await page.getByTestId('clear-done').click()
    await expect(page.getByTestId('task-title')).toHaveCount(0)
    await expect(bar(page).getByTestId('undo-message')).toHaveText(msg.undo.clearedTasks(1))
    await undoButton(page).click()
    await expect(page.getByTestId('task-title')).toHaveText(['pay rent'])
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ id: 't1', cleared_at: null, status: 'done' })
  })

  test('marking a quest done can be undone: the completion comes off the log', async ({ page }) => {
    server.seed('quests', [{ id: 'q1', title: 'Paint the fence', status: 'accepted', times_picked: 1 }])
    await open(page, '/quests')
    await page.getByRole('button', { name: 'Mark done: Paint the fence' }).click()
    await expect(bar(page).getByTestId('undo-message')).toHaveText(msg.undo.questDone('Paint the fence'))
    await undoButton(page).click()
    await expect(page.getByRole('heading', { name: msg.quests.inProgress })).toBeVisible()
    await expect.poll(() => server.written('quest_logs').at(-1)?.deleted_at).toBeTruthy()
    await expect.poll(() => server.written('quests').at(-1)).toMatchObject({ id: 'q1', status: 'accepted' })
  })

  test('an event with people invited still asks first', async ({ page }) => {
    server.seed('events', [{ id: 'e1', title: 'Party', notes: null, start_date: DAY, start_time: '19:00', end_date: DAY, end_time: '21:00', repeat: 'never', reminder_minutes: null }])
    server.seed('event_invites', [{ id: 'i1', event_id: 'e1', host_name: 'Test Person', name: 'Pat', email: null, phone: '5550109000', response: 'pending' }])
    await open(page, `/calendar?date=${DAY}&event=e1`)
    await page.getByTestId('calendar-item').getByRole('button', { name: msg.calendar.view.edit }).click()
    await page.getByRole('dialog', { name: msg.calendar.editor.heading }).getByRole('button', { name: msg.calendar.editor.delete }).click()
    await expect(page.getByRole('alertdialog', { name: msg.calendar.confirmDelete.heading })).toBeVisible()
  })
})

test.describe('Spec §2 Calm by design', () => {
  test('plain outline icons, no emoji, on the app’s pages', async ({ page }) => {
    server.seed('habits', [{ id: 'h1', title: 'Take meds', notify_time: '08:00', timer_minutes: null, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', is_priority: true, current_streak: 3, best_streak: 5 }])
    const emoji = /\p{Extended_Pictographic}/u
    for (const path of ['/', '/habits', '/account', '/quests']) {
      await open(page, path)
      await expect(page.locator('main')).toBeVisible()
      await page.waitForLoadState('networkidle')
      const text = await page.locator('body').innerText()
      expect(text.replace(/[✓✕©]/g, ''), path).not.toMatch(emoji)
    }
    await open(page, '/account')
    await expect(page.locator('[data-icon="user"]').first()).toBeVisible()
  })

})

test.describe('Spec §2 Calm by design: the same look everywhere', () => {
  test('a chosen option is a soft tint with a check mark, not a solid fill (routine form)', async ({ page }) => {
    await open(page, '/routines')
    await page.getByRole('button', { name: /New routine/ }).click()
    const dialog = page.getByRole('dialog', { name: msg.routines.editor.newHeading })
    await dialog.getByRole('checkbox', { name: /Run anytime/ }).uncheck()
    const mon = dialog.getByRole('group', { name: msg.habits.editor.weekdays }).getByRole('button', { name: 'Mon' })
    await expect(mon).toHaveAttribute('aria-pressed', 'true')
    await expect(mon).toHaveClass(/choice-on/)
    const save = dialog.getByRole('button', { name: msg.routines.editor.save })
    const [chipBg, saveBg] = await Promise.all([mon.evaluate((b) => getComputedStyle(b).backgroundColor), save.evaluate((b) => getComputedStyle(b).backgroundColor)])
    expect(chipBg).not.toBe(saveBg)
    await expect(dialog.getByTestId('routine-schedule').getByRole('radiogroup', { name: msg.forms.howOften })).toBeVisible()
    // The reminder time stands alone, with no Reminders box around it.
    await expect(dialog.getByLabel(/Reminder time/)).toBeVisible()
    await expect(dialog.getByRole('group', { name: msg.forms.reminders })).toHaveCount(0)
  })

  test('every task row ends in the same trash can, and its title opens the editor: today and Undated', async ({ page }) => {
    server.seed('tasks', [task('t1', 'pay rent'), task('t2', 'someday', { due_date: null })])
    await open(page, '/tasks')
    await expect(page.getByRole('button', { name: msg.tasks.deleteLabel('pay rent') })).toBeVisible()
    await page.getByRole('tab', { name: msg.tasks.undatedHeading }).click()
    await expect(page.getByRole('button', { name: msg.tasks.deleteLabel('someday') })).toBeVisible()
    await page.getByText('someday').click()
    await expect(page.getByRole('dialog', { name: msg.tasks.editor.heading })).toBeVisible()
  })

  test('Vault item editor: bucket and notes in view, rating and link in More details, as in Capture', async ({ page }) => {
    server.seed('vault_items', [{ id: 'v1', bucket_id: 'bucket-1', title: 'Luigi’s', notes: null, created_at: '2026-11-09T12:00:00Z' }])
    await open(page, '/vault?bucket=bucket-1')
    await page.getByRole('button', { name: 'Open Luigi’s' }).click()
    const dialog = page.getByRole('dialog', { name: msg.vault.itemEditor.heading })
    await expect(dialog.getByRole('textbox', { name: msg.capture.notesLabel })).toBeVisible()
    await expect(dialog.getByRole('group', { name: msg.capture.bucketLabel })).toBeVisible()
    await expect(dialog.getByLabel(msg.vault.itemEditor.link)).toBeHidden()
    await dialog.getByTestId('vault-more').getByText(msg.forms.moreOptions).click()
    await expect(dialog.getByLabel(msg.vault.itemEditor.link)).toBeVisible()
  })

  test('Dashboard: days since your worst day shows once', async ({ page }) => {
    server.seed('tasks', [task('ty', 'yesterday task', { due_date: '2026-11-09', status: 'done', completed_at: '2026-11-09T15:00:00Z' })])
    await open(page, '/')
    await expect(page.getByTestId('dash-key')).toContainText(msg.dashboard.worstDay)
    await expect(page.getByTestId('dash-worst-day')).toHaveCount(1)
    await expect(page.getByTestId('dash-yesterday')).toContainText(msg.nav.routines)
  })
})
