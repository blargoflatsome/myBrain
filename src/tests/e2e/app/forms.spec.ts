import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { expectNoSidewaysScroll } from '../support/layout'
import { messages as msg } from '../../../messages'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:20:00Z')

const DAY = '2026-11-10'

let server: FakeSupabase

// Long things people type (docs/rules/tests.md): a long sentence and an unbroken pasted link.

const LONG_LINE = 'Remember to call the insurance company about the claim from the car accident last spring before Friday'

const LONG_WORD = 'https://example.com/a/really/long/link/that/someone/pasted/without/any/spaces/in/it/at/all?with=query&and=more'

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Forms: optional details in More details, formatted notes', () => {
  test('the task editor has the same fields as Capture, all in view: date, notes, priority, then tags', async ({ page }) => {
    server.seed('tasks', [{ id: 't1', title: 'pay rent', notes: null, due_date: DAY, priority: 1, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' }])
    await open(page, '/tasks')
    await page.getByText('pay rent').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await expect(dialog.getByText(msg.forms.moreOptions)).toHaveCount(0)
    await expect(dialog.getByRole('group', { name: msg.tasks.priorityLabel })).toBeVisible()
    await expect(dialog.getByRole('combobox', { name: msg.tags.add })).toBeVisible()
    const notes = dialog.getByRole('textbox', { name: msg.capture.notesLabel })
    await notes.click()
    await page.keyboard.type('Bring the ')
    await dialog.getByRole('button', { name: msg.editor.bold }).click()
    await page.keyboard.type('checkbook')
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect.poll(() => server.lastWrite('tasks')?.notes).toBe('<p>Bring the <strong>checkbook</strong></p>')
  })

  test('old plain notes still show, and long ones wrap at 320 px', async ({ page }) => {
    server.seed('tasks', [{ id: 't1', title: 'pay rent', notes: `${LONG_LINE}\n${LONG_WORD}`, due_date: DAY, priority: 3, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' }])
    await open(page, '/tasks')
    await page.getByText('pay rent').click()
    const notes = page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByRole('textbox', { name: msg.capture.notesLabel })
    await expect(notes).toBeVisible()
    await expect(notes).toContainText(LONG_LINE)
    await page.setViewportSize({ width: 320, height: 700 })
    await expectNoSidewaysScroll(page)
  })
})
