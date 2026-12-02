import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { messages as msg } from '../../../messages'
import { expectPath } from '../support/nav'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:00:00Z')

let server: FakeSupabase

async function open(page: Page, path: string) {
  await page.clock.install({ time: NOW })
  await page.goto(path)
}

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 Global search and tags', () => {
  function seedSearchable() {
    server.seed('tasks', [{ id: 't1', title: 'Book café table', notes: 'for Sam', due_date: '2026-11-12', priority: 1, status: 'open', source: 'manual' }])
    server.seed('vault_items', [{ id: 'v1', bucket_id: 'bucket-1', title: 'Luigi’s', notes: 'Best cafe in town' }])
    server.seed('quests', [{ id: 'q1', title: 'Learn to bake', status: 'open' }])
    server.seed('tags', [{ id: 'tag-food', name: 'food' }])
    server.seed('item_tags', [{ id: 'it1', tag_id: 'tag-food', item_type: 'task', item_id: 't1' }])
  }
  async function openSearch(page: Page) {
    const header = page.getByRole('banner').getByRole('button', { name: msg.nav.search })
    if (await header.isVisible()) await header.click()
    else await page.getByRole('navigation', { name: msg.nav.label }).getByRole('button', { name: msg.nav.search }).click()
    return page.getByRole('dialog', { name: msg.nav.search })
  }

  test('search opens over the page and finds items of every type, ignoring case and accents', async ({ page }) => {
    seedSearchable()
    await open(page, '/habits')
    const dialog = await openSearch(page)
    await expectPath(page, '/habits')
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('CAFE')
    await expect(dialog.getByTestId('results-task')).toContainText('Book café table')
    await expect(dialog.getByTestId('results-vault_item')).toContainText('Luigi’s')
    await expect(dialog.getByTestId('results-vault_item')).toContainText('Restaurant reviews')
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('zebra')
    await expect(dialog.getByRole('status')).toHaveText("I can't find anything matching that.")
  })

  test('tapping a result opens it where it lives', async ({ page }) => {
    seedSearchable()
    await open(page, '/')
    let dialog = await openSearch(page)
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('luigi')
    await dialog.getByTestId('search-result').click()
    await expect(page).toHaveURL(/\/vault\?bucket=bucket-1/)
    await expect(page.getByRole('dialog', { name: msg.vault.itemEditor.heading })).toBeVisible()
    await page.getByRole('dialog', { name: msg.vault.itemEditor.heading }).getByRole('button', { name: msg.share.close }).first().click()

    dialog = await openSearch(page)
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('cafe table')
    await dialog.getByTestId('search-result').click()
    await expect(page.getByRole('dialog', { name: msg.tasks.editor.heading })).toBeVisible()
    await expect(page.getByRole('dialog', { name: msg.tasks.editor.heading }).getByLabel(msg.capture.titleLabel)).toHaveValue('Book café table')
  })

  test('Filters are behind one button; a tag alone lists everything with it, and what is on shows under the box', async ({ page }) => {
    seedSearchable()
    await open(page, '/')
    const dialog = await openSearch(page)
    await expect(dialog.getByTestId('search-filter-panel')).toHaveCount(0)
    await dialog.getByTestId('search-filters').click()
    await dialog.getByTestId('search-filter-panel').getByRole('button', { name: '#food' }).click()
    await dialog.getByRole('button', { name: msg.search.closeFilters }).click()
    await expect(dialog.getByTestId('search-filters')).toHaveAccessibleName(msg.search.filtersOn(1))
    await expect(dialog.getByTestId('search-result')).toHaveCount(1)
    await expect(dialog.getByTestId('search-result')).toContainText('Book café table')
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('cafe')
    await expect(dialog.getByTestId('search-result')).toHaveCount(1)
    await dialog.getByRole('button', { name: msg.search.removeFilter('#food') }).click()
    await expect(dialog.getByTestId('search-result')).toHaveCount(2)
  })

  test('typed words that name a tag offer it as a filter, as a choice; a whole #tag and a space becomes the filter (SPEC §5 Suggested filters)', async ({ page }) => {
    seedSearchable()
    await open(page, '/')
    const dialog = await openSearch(page)
    const box = dialog.getByRole('searchbox', { name: msg.search.placeholder })
    await box.fill('food')
    await expect(dialog.getByTestId('search-result')).toHaveCount(0) // "food" is only a tag, not words anything says
    await dialog.getByRole('button', { name: msg.search.suggestTag('food') }).click()
    await expect(box).toHaveValue('')
    await expect(dialog.getByTestId('search-result')).toContainText(['Book café table'])

    await dialog.getByRole('button', { name: msg.search.clearFilters }).click()
    await box.pressSequentially('#fo')
    await expect(dialog.getByTestId('search-tag-suggestions')).toContainText('#food')
    await expect(dialog.getByRole('status')).toHaveCount(0) // a tag being picked isn't searched as words
    await box.pressSequentially('od ')
    await expect(box).toHaveValue('')
    await expect(dialog.getByRole('button', { name: msg.search.removeFilter('#food') })).toBeVisible()
  })

  test('before I type, Search shows what I opened and made lately; under All each type shows its best 5 and Show all (SPEC §5 Before I type, Short groups)', async ({ page }) => {
    server.seed('quests', Array.from({ length: 7 }, (_, i) => ({ id: `q${i}`, title: `Bake bread ${i}`, status: 'open', created_at: `2026-11-0${i + 1}T00:00:00Z` })))
    await open(page, '/')
    let dialog = await openSearch(page)
    await expect(dialog.getByTestId('search-recent-added').getByTestId('search-result').first()).toContainText('Bake bread 6')
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('bake')
    await expect(dialog.getByTestId('search-result')).toHaveCount(5)
    await dialog.getByRole('button', { name: msg.search.showAll(7, msg.search.types.quest) }).click()
    await expect(dialog.getByTestId('search-result')).toHaveCount(7)
    await dialog.getByTestId('search-result').filter({ hasText: 'Bake bread 3' }).click()
    await expect(page.getByRole('dialog')).toBeVisible() // the quest opens in its editor
    await page.keyboard.press('Escape')

    dialog = await openSearch(page)
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('')
    await expect(dialog.getByTestId('search-recent-opened')).toContainText('Bake bread 3')
    // Filters reset when Search closes.
    await expect(dialog.getByTestId('search-filters')).toHaveAccessibleName(msg.search.filters)
  })

  test('tags can be added to a task', async ({ page }) => {
    server.seed('tasks', [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', title: 'Pay rent', due_date: '2026-11-10', priority: 1, status: 'open', source: 'manual' }])
    await open(page, '/tasks')
    await page.getByRole('button', { name: /^Pay rent/ }).click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.heading })
    await dialog.getByRole('combobox', { name: msg.tags.add }).fill('money')
    await dialog.getByRole('combobox', { name: msg.tags.add }).press('Enter')
    await expect(dialog.getByTestId('tag-chip')).toHaveText(/#money/)
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect.poll(() => server.written('item_tags').length).toBe(1)
    expect(server.written('item_tags')[0]).toMatchObject({ item_type: 'task', item_id: 'aaaaaaaa-0000-4000-8000-000000000001' })
    expect(server.written('tags')[0]).toMatchObject({ name: 'money' })
  })

  test('a #word typed in a task title offers my tags, and saving makes it a tag and takes it out of the title (SPEC §5 #tags as I write)', async ({ page }) => {
    server.seed('tags', [{ id: 'tag-house', name: 'house' }])
    await open(page, '/tasks')
    await page.getByTestId('new-task').click()
    const dialog = page.getByRole('dialog', { name: msg.tasks.editor.newHeading })
    const box = dialog.getByRole('textbox', { name: msg.tasks.editor.title })
    await box.fill('Fix the roof #ho')
    await dialog.getByTestId('hashtag-hints').getByRole('button', { name: '#house' }).click()
    await expect(box).toHaveValue('Fix the roof #house ')
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect.poll(() => server.written('tasks').at(-1)).toMatchObject({ title: 'Fix the roof' })
    await expect.poll(() => server.written('item_tags').at(-1)).toMatchObject({ item_type: 'task', tag_id: 'tag-house' })
  })

  test('SPEC §5 Journal, Important days: a day I mark Important is listed by Journal with the Important filter and opens where it lives', async ({ page }) => {
    server.seed('journal_entries', [
      { id: 'j1', date: '2026-11-08', body: '<p>Had an insight about mornings</p>', stats: {}, stats_final: true, auto: false },
      { id: 'j2', date: '2026-11-07', body: '<p>An ordinary day</p>', stats: {}, stats_final: true, auto: false },
    ])
    await open(page, '/journal')
    const day = page.getByTestId('journal-entry-2026-11-08')
    await day.getByTestId('journal-important').click()
    await expect(day.getByTestId('journal-important')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => server.written('journal_entries').find((e) => e.id === 'j1')?.important).toBe(true)

    const dialog = await openSearch(page)
    await dialog.getByTestId('search-filters').click()
    await dialog.getByTestId('search-type').getByRole('button', { name: msg.search.types.journal_entry }).click()
    await dialog.getByTestId('search-important').click()
    await expect(dialog.getByTestId('search-result')).toHaveCount(1)
    await dialog.getByTestId('search-result').click()
    await expect(page).toHaveURL(/\/journal\?date=2026-11-08/)
  })

  test('SPEC §2 Long lists come in pages: one type lists every match in pages, and new words start again from the first page', async ({ page }) => {
    // 41 important days from Sep 1 (three pages); the 25 newest mention sleep (two pages).
    const day = (i: number) => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10)
    server.seed('journal_entries', Array.from({ length: 41 }, (_, i) => ({ id: `j${i}`, date: day(i), body: i >= 16 ? '<p>Slept well</p>' : '<p>Worth keeping</p>', important: true, stats: {}, stats_final: true, auto: false })))
    await open(page, '/')
    const dialog = await openSearch(page)
    await dialog.getByTestId('search-filters').click()
    await dialog.getByTestId('search-type').getByRole('button', { name: msg.search.types.journal_entry }).click()
    await dialog.getByTestId('search-important').click()
    await dialog.getByRole('button', { name: msg.search.closeFilters }).click()
    await expect(dialog.getByTestId('search-result')).toHaveCount(20)
    await dialog.getByTestId('page-controls').getByRole('button', { name: msg.pages.next }).click()
    await expect(dialog.getByTestId('page-controls')).toContainText(msg.pages.position(2, 3))
    await dialog.getByRole('searchbox', { name: msg.search.placeholder }).fill('slept')
    await expect(dialog.getByTestId('page-controls')).toContainText(msg.pages.position(1, 2))
    await expect(dialog.getByTestId('search-result')).toHaveCount(20)
  })
})

