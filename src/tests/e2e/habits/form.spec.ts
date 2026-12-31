import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
import { messages as msg } from '../../../messages'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:20:00Z')

let server: FakeSupabase

// Long things people type (docs/rules/tests.md): a long sentence and an unbroken pasted link.

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Habits: the form', () => {
  test('a habit with a reminder time opens with Reminders unfolded; notes typed there are saved with it', async ({ page }) => {
    server.seed('habits', [{ id: 'h1', title: 'Stretch', notify_time: '08:00', timer_minutes: null, weekdays: [4], start_date: '2026-11-01', current_streak: 0, best_streak: 0 }])
    await open(page, '/habits')
    await page.getByRole('button', { name: /Stretch/ }).first().click()
    const dialog = page.getByRole('dialog', { name: msg.habits.editor.heading })
    await expect(dialog.getByLabel(msg.habits.editor.notifyTime)).toBeVisible()
    await dialog.getByRole('textbox', { name: msg.capture.notesLabel }).fill('Ten minutes, before coffee')
    await dialog.getByRole('button', { name: msg.habits.editor.save }).click()
    await expect.poll(() => server.written('habits').at(-1)).toMatchObject({ id: 'h1', notes: expect.stringContaining('Ten minutes, before coffee') })
  })
})
