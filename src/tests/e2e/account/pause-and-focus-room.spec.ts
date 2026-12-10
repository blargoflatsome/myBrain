import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'

let server: FakeSupabase

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Habits: Pause all streaks', () => {
  test('turning it on pauses from today, and the Habits page says so', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-10T15:00:00Z') })
    server.seed('habits', [{ id: 'h1', title: 'Stretch', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01' }])
    await page.goto('/account')
    await page.getByTestId('pause-streaks').check()
    await expect.poll(() => server.written('habit_pauses')[0]).toMatchObject({ start_date: '2026-11-10', end_date: null })
    await page.goto('/habits')
    await expect(page.getByTestId('habits-paused')).toHaveText(msg.habits.pausedLine)
  })
})

test.describe('Spec §5 Focus timer: Show me in the focus room', () => {
  test('on by default; turning it off is saved to my profile', async ({ page }) => {
    await page.goto('/account')
    const box = page.getByTestId('focus-room-setting')
    await expect(box).toBeChecked()
    await box.uncheck()
    await expect.poll(() => server.profile.focus_room).toBe(false)
  })

  test('a change that did not save (offline) says so, and the box goes back to what my profile says', async ({ page, context }) => {
    await page.goto('/account')
    const box = page.getByTestId('focus-room-setting')
    await expect(box).toBeChecked()
    await context.setOffline(true)
    await box.click()
    await expect(page.getByTestId('focus-room-settings').getByRole('status')).toHaveText(msg.profile.offline)
    await expect(box).toBeChecked()
    expect(server.profile.focus_room).not.toBe(false)
  })
})
