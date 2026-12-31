import { expect, test, type Locator, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { LONG_LINE, PARAGRAPH } from '../support/longText'
import { openAt } from '../support/nav'
import { messages as msg } from '../../../messages'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:20:00Z')

const DAY = '2026-11-10'

let server: FakeSupabase

// Long things people type (docs/rules/tests.md): a long sentence and an unbroken pasted link.

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §2 Windows: a close ✕ top right, and a click outside closes', { tag: '@phone' }, () => {
  test.beforeEach(() => {
    server.seed('tasks', [{ id: 't1', title: 'pay rent', notes: null, due_date: DAY, priority: 1, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' }])
  })

  test('the ✕ sits in the top right corner and closes the window', async ({ page }) => {
    await open(page, '/tasks')
    await page.getByText('pay rent').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    const x = dialog.getByRole('button', { name: msg.share.close }).and(dialog.getByTestId('close-x'))
    const box = (await dialog.boundingBox())!
    const xBox = (await x.boundingBox())!
    expect(xBox.x + xBox.width).toBeGreaterThan(box.x + box.width - 16)
    expect(xBox.y).toBeLessThan(box.y + 16)
    await x.click()
    await expect(dialog).toBeHidden()
  })

  test('a click on the dimmed background closes it; a click inside does not', async ({ page }) => {
    await open(page, '/tasks')
    await page.getByText('pay rent').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await dialog.getByRole('heading', { name: msg.tasks.editor.heading }).click()
    await expect(dialog).toBeVisible()
    await page.mouse.click(4, 4)
    await expect(dialog).toBeHidden()
  })
})

test.describe('SPEC §2 Windows: nothing I tap sits under the phone\'s status bar or its blur', { tag: '@phone' }, () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can pretend the screen has a status bar and notch')
  // Short enough that a window with a long form fills the height.
  test.use({ viewport: { width: 390, height: 600 } })

  const STATUS_BAR = 59
  // iOS also blurs what is just below its status bar (style.css --status-bar).
  const CLEAR = STATUS_BAR + 28

  const pretendStatusBar = async (page: Page) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: STATUS_BAR, bottom: 34 } })
  }

  const editTask = async (page: Page) => {
    await page.getByText('pay rent').click()
    return page.getByRole('dialog', { name: msg.tasks.editor.heading })
  }
  const windows: { name: string; closeButton: (page: Page) => Promise<Locator> }[] = [
    { name: 'Edit task', closeButton: async (page) => (await editTask(page)).getByTestId('close-x') },
    {
      name: 'writing notes full screen',
      closeButton: async (page) => {
        await (await editTask(page)).getByRole('button', { name: msg.editor.fullScreen }).click()
        return page.getByRole('button', { name: msg.editor.exitFullScreen })
      },
    },
    {
      name: 'Capture',
      closeButton: async (page) => {
        await page.getByRole('button', { name: msg.capture.openButton }).click()
        return page.getByTestId('capture-dialog').getByTestId('close-x')
      },
    },
    {
      name: 'Search',
      closeButton: async (page) => {
        await page.getByRole('button', { name: msg.search.open }).click()
        return page.getByTestId('search-dialog').getByTestId('close-x')
      },
    },
    {
      name: 'Breathe',
      closeButton: async (page) => {
        await page.getByTestId('breathe-open').click()
        return page.getByTestId('breathe').getByTestId('close-x')
      },
    },
    {
      name: 'Focus timer',
      closeButton: async (page) => {
        await page.getByTestId('focus-open').click()
        return page.getByTestId('focus-close')
      },
    },
  ]

  test('the header buttons are below it', async ({ page }) => {
    await pretendStatusBar(page)
    await open(page, '/tasks')
    const button = page.getByTestId('focus-open')
    await expect(button).toBeVisible()
    expect((await button.boundingBox())!.y).toBeGreaterThanOrEqual(CLEAR)
  })

  for (const { name, closeButton } of windows) {
    test(`${name}: the way out is below it`, async ({ page }) => {
      server.seed('tasks', [{ id: 't1', title: 'pay rent', notes: null, due_date: DAY, priority: 1, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' }])
      await pretendStatusBar(page)
      await open(page, '/tasks')
      const button = await closeButton(page)
      await expect(button).toBeVisible()
      await expect.poll(async () => (await button.boundingBox())!.y).toBeGreaterThanOrEqual(CLEAR)
      await button.click()
      await expect(button).toBeHidden()
    })
  }

  test('a priority reminder with a very long title and notes starts below it, and scrolls to its buttons', async ({ page }) => {
    server.seed('tasks', [{ id: 't1', title: `${LONG_LINE} `.repeat(3), notes: PARAGRAPH, due_date: DAY, priority: 3, reminder_time: '08:00', status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' }])
    await pretendStatusBar(page)
    await open(page, '/tasks')
    const reminder = page.getByTestId('priority-reminder')
    await expect(reminder.getByTestId('priority-title')).toBeVisible()
    await reminder.evaluate((d) => d.scrollTo(0, 0))
    expect((await reminder.getByText(msg.priority.eyebrow).boundingBox())!.y).toBeGreaterThanOrEqual(CLEAR)
    await reminder.getByRole('button', { name: msg.priority.snooze }).click()
    await expect(reminder).toBeHidden()
  })
})
