import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { openAt } from '../support/nav'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'
import { habitRow, questRow } from '../../support/rows'

// SPEC §2 Tags on every list: one Tags button (Show only, Group by tag) on Tasks, Habits, Routines, Quests and the Vault.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-10T14:00:00Z') // a Tuesday
const m = msg.tagView

let server: FakeSupabase
const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000001${n}`
const titles = (page: Page) => page.getByTestId('task-title').filter({ visible: true })

test('Today: Show only one tag, then group by tag; what is on shows as chips and is remembered (SPEC §2 Tags on every list)', async ({ page }) => {
  server.seed('tasks', ['Fix roof', 'Mow lawn', 'Buy milk'].map((title, i) => ({ id: id(i), title, due_date: '2026-11-10', priority: 1, status: 'open', source: 'manual' })))
  server.seed('tags', [{ id: 'tag-house', name: 'house' }, { id: 'tag-weekend', name: 'weekend' }])
  server.seed('item_tags', [
    { id: 'l1', tag_id: 'tag-house', item_type: 'task', item_id: id(0) },
    { id: 'l2', tag_id: 'tag-weekend', item_type: 'task', item_id: id(0) },
    { id: 'l3', tag_id: 'tag-weekend', item_type: 'task', item_id: id(1) },
  ])
  await open(page, '/tasks')
  const button = page.getByTestId('tag-view')
  await button.click()
  const panel = page.getByTestId('tag-view-panel')
  await panel.getByRole('button', { name: '#house' }).click()
  await expect(titles(page)).toHaveText(['Fix roof'])
  await panel.getByRole('button', { name: m.noTag }).click()
  await expect(titles(page)).toHaveText(['Fix roof', 'Buy milk']) // either chosen tag
  await panel.getByRole('button', { name: m.done }).click()
  await expect(button).toBeFocused()
  await expect(button).toHaveText(m.buttonOn(2))

  // One tap takes a choice off; the chip goes with it, so focus returns to the Tags button (WCAG 2.4.3).
  await page.getByTestId('tag-view-chips').getByRole('button', { name: m.remove('#house') }).click()
  await expect(button).toBeFocused()
  await page.getByTestId('tag-view-chips').getByRole('button', { name: m.remove(m.noTag) }).click()
  await expect(titles(page)).toHaveText(['Fix roof', 'Mow lawn', 'Buy milk'])

  await button.click()
  await page.getByTestId('tag-view-group').check()
  await expect(page.getByTestId('tag-group-tag-house').getByTestId('task-title')).toHaveText(['Fix roof'])
  await expect(page.getByTestId('tag-group-tag-weekend').getByTestId('task-title')).toHaveText(['Fix roof', 'Mow lawn'])
  await expect(page.getByTestId('tag-group-none').getByTestId('task-title')).toHaveText(['Buy milk'])
  await page.getByRole('button', { name: m.heading('#weekend', 2) }).click()
  await expect(page.getByTestId('tag-group-tag-weekend').getByTestId('task-title').first()).toBeHidden()

  await page.reload()
  await expect(page.getByRole('button', { name: m.heading('#weekend', 2) })).toHaveAttribute('aria-expanded', 'false')
  await page.getByTestId('tag-view-chips').getByRole('button', { name: m.clear }).click()
  await expect(button).toBeFocused()
  await expect(page.getByTestId('tag-group-none')).toHaveCount(0)
  await expect(titles(page)).toHaveText(['Fix roof', 'Mow lawn', 'Buy milk'])
})

test('Habits: grouped, the tag sections replace Today and Not today, each habit keeping its own row (SPEC §5 Habits, Tags)', async ({ page }) => {
  const habit = (hid: string, title: string, weekdays: number[]) => habitRow({ id: hid, title, weekdays, start_date: '2026-11-01' })
  server.seed('habits', [habit('h1', 'Stretch', [2]), habit('h2', 'Water plants', [4])])
  server.seed('tags', [{ id: 'tag-home', name: 'home' }])
  server.seed('item_tags', [{ id: 'l1', tag_id: 'tag-home', item_type: 'habit', item_id: 'h2' }])
  await open(page, '/habits')
  await expect(page.getByRole('heading', { name: msg.habits.notTodayHeading })).toBeVisible()
  await page.getByTestId('tag-view').click()
  await page.getByTestId('tag-view-group').check()
  await expect(page.getByRole('heading', { name: msg.habits.todayHeading })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: msg.habits.notTodayHeading })).toHaveCount(0)
  await expect(page.getByTestId('tag-group-tag-home')).toContainText('Water plants')
  await expect(page.getByTestId('tag-group-none').getByTestId('habit-toggle')).toHaveCount(1) // Stretch is due today
})

test('Routines: grouped, each routine is listed under its tag, its title a heading one level below the tag (SPEC §5 Routines, Tags)', async ({ page }) => {
  const routine = (rid: string, title: string) => ({ id: rid, title, notify_time: null, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01' })
  server.seed('routines', [routine(id(0), 'Morning'), routine(id(1), 'Evening')])
  server.seed('tags', [{ id: 'tag-home', name: 'home' }])
  server.seed('item_tags', [{ id: 'l1', tag_id: 'tag-home', item_type: 'routine', item_id: id(0) }])
  await open(page, '/routines')
  await page.getByTestId('tag-view').click()
  await page.getByTestId('tag-view-group').check()
  await expect(page.getByRole('heading', { level: 2, name: m.heading('#home', 1) })).toBeVisible()
  await expect(page.getByTestId('tag-group-tag-home').getByRole('heading', { level: 3, name: 'Morning' })).toBeVisible()
  await expect(page.getByTestId('tag-group-none').getByRole('heading', { level: 3, name: 'Evening' })).toBeVisible()
})

test('a bucket takes tags in Bucket settings, and the Vault page groups buckets by them (SPEC §5 Bucket tags)', async ({ page }) => {
  server.seed('vault_buckets', [{ id: 'b-books', name: 'Books to read', position: 7, checkable: false, starred: false }])
  await open(page, '/vault?bucket=b-books')
  await page.getByTestId('bucket-settings').click()
  const settings = page.getByRole('dialog', { name: msg.vault.settings })
  await settings.getByRole('combobox', { name: msg.tags.add }).fill('reading')
  await settings.getByRole('combobox', { name: msg.tags.add }).press('Enter')
  await settings.getByRole('button', { name: msg.vault.bucketEditor.save }).click()
  await expect.poll(() => server.written('item_tags').at(-1)).toMatchObject({ item_type: 'vault_bucket', item_id: 'b-books' })

  await page.goto('/vault')
  await page.getByTestId('tag-view').click()
  await page.getByTestId('tag-view-group').check()
  await expect(page.locator('[data-testid^="tag-group-"]').filter({ hasText: 'Books to read' }).getByRole('heading')).toHaveText(m.heading('#reading', 1))
})

test('Quests: tagged in the editor, shown by tag across pages, and grouped with Undo in reach (SPEC §5 Random Quest, Tags)', async ({ page }) => {
  // Eleven quests, so the last one (by title) is on page 2 until the list is narrowed to its tag.
  server.seed('quests', [...'ABCDEFGHIJ'].map((c, i) => questRow({ id: `q${i}`, title: `${c} quest` })).concat(questRow({ id: 'q-z', title: 'Zip line' })))
  server.seed('tags', [{ id: 'tag-fun', name: 'fun' }])
  server.seed('item_tags', [{ id: 'l1', tag_id: 'tag-fun', item_type: 'quest', item_id: 'q-z' }])
  await open(page, '/quests')
  const quests = page.getByTestId('quest-title').filter({ visible: true })
  await expect(quests).toHaveCount(10)
  await page.getByTestId('tag-view').click()
  await page.getByTestId('tag-view-panel').getByRole('button', { name: '#fun' }).click()
  await expect(quests).toHaveText(['Zip line'])
  await page.getByTestId('tag-view-chips').getByRole('button', { name: m.clear }).click()

  await quests.first().click()
  const editor = page.getByRole('dialog', { name: msg.quests.editor.heading })
  await editor.getByRole('combobox', { name: msg.tags.add }).fill('garden')
  await editor.getByRole('combobox', { name: msg.tags.add }).press('Enter')
  await editor.getByRole('button', { name: msg.quests.editor.save }).click()
  await expect.poll(() => server.written('item_tags').at(-1)).toMatchObject({ item_type: 'quest', item_id: 'q0' })

  await page.getByTestId('tag-view-group').check()
  await expect(page.getByRole('button', { name: m.heading('#garden', 1) })).toBeVisible()
  await expect(page.getByTestId('tag-group-none').getByTestId('quest-title')).toHaveCount(9)
  // Deleting a tag's only quest takes its section away; its Undo still shows and brings both back.
  const fun = page.getByTestId('tag-group-tag-fun')
  await fun.getByRole('button', { name: msg.quests.deleteLabel('Zip line') }).click()
  await expect(fun).toHaveCount(0)
  await page.getByTestId('undo-line').getByRole('button').click()
  await expect(fun.getByTestId('quest-title')).toHaveText(['Zip line'])
})
