import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase, TEST_USER_ID as ME } from '../support/fakeSupabase'
import { messages as msg } from '../../../messages'

// SPEC §5 The Vault, Comments. The clock is pinned (SPEC §3), and the seeded comments are
// older than what the fake server stamps on new rows (2026-11-06 12:00).
const MEGAN = '22222222-2222-4222-8222-222222222222'
const C1 = '33333333-3333-4333-8333-333333333333'
const C2 = '44444444-4444-4444-8444-444444444444'
const m = msg.vault.comments
let server: FakeSupabase

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.clock.install({ time: new Date('2026-11-06T15:00:00Z') })
  server.seed('vault_buckets', [{ id: 'b-web', name: 'Website', position: 5, checkable: false }])
  server.seed('vault_shares', [{ id: 's-megan', bucket_id: 'b-web', member: MEGAN }])
  server.seed('vault_items', [{ id: 'v-1', bucket_id: 'b-web', title: 'New header', added_by: MEGAN }, { id: 'v-2', bucket_id: 'bucket-1', title: 'Not shared' }])
  const base = { user_id: MEGAN, item_id: 'v-1', bucket_id: 'b-web', parent_id: null, author_name: 'Megan' }
  server.seed('vault_comments', [
    { ...base, id: C1, body: 'Make it smaller?', created_at: '2026-11-06T09:00:00Z' },
    { ...base, id: C2, body: 'Or blue?', created_at: '2026-11-06T10:00:00Z' },
  ])
  server.seed('notifications', [{
    id: 'n-1', kind: 'vault_comment', item_id: C1, title: 'Megan commented on New header', body: 'Make it smaller?',
    url: `/vault?bucket=b-web&item=v-1&comment=${C1}`, local_date: '2026-11-06', sent_at: '2026-11-06T09:00:00Z', read_at: null,
  }])
})

test('a comment shows its author’s picture if we’re connected, and the person icon if not', async ({ page }) => {
  const picture = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  server.rpcResults.my_connections = [{ friend_id: MEGAN, display_name: 'Megan', avatar_url: picture, since: '2026-11-01T00:00:00Z' }]
  server.seed('vault_comments', [{ id: 'c-stranger', user_id: '55555555-5555-4555-8555-555555555555', item_id: 'v-1', bucket_id: 'b-web', parent_id: null, author_name: 'Sam', body: 'Hi', created_at: '2026-11-06T08:00:00Z' }])
  await page.goto(`/vault?bucket=b-web&item=v-1&comment=${C1}`)
  await expect(page.locator(`#comment-${C1}`).getByTestId('avatar-picture')).toHaveAttribute('src', picture)
  await expect(page.locator('#comment-c-stranger').getByTestId('avatar-icon')).toBeVisible()
})

const talk = (page: Page) => page.getByTestId('vault-comments')
const last = (table: string) => server.written(table).at(-1)

test('the bell alert opens its comment and counts as seen; I reply, like, edit and delete with Undo', async ({ page }) => {
  await page.goto('/tasks')
  await expect(page.getByTestId('alerts-count').first()).toHaveText('1')
  await page.getByTestId('alerts-bell').first().click()
  await page.getByTestId('alert').getByRole('button', { name: /^New Megan commented/ }).click()
  await expect(page.locator(`#comment-${C1}`)).toBeFocused()
  await expect(page.locator(`#comment-${C1}`).getByTestId('comment-author')).toHaveText('Megan')
  await expect.poll(() => last('notifications')).toMatchObject({ id: 'n-1', read_at: expect.any(String) })

  // A like, then taken back: the same row.
  const like = page.locator(`#comment-${C1}`).getByRole('button', { name: m.like('Megan') })
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => last('vault_comment_likes')).toMatchObject({ comment_id: C1, deleted_at: null })
  await like.click()
  await expect.poll(() => last('vault_comment_likes')).toMatchObject({ comment_id: C1, deleted_at: expect.any(String) })

  // A reply from the one box; replying brings its thread to the top (newest first is the default).
  await expect(talk(page).getByTestId('comment-thread').first()).toContainText('Or blue?')
  await page.locator(`#comment-${C1}`).getByRole('button', { name: m.replyTo('Megan') }).click()
  await expect(talk(page).getByRole('textbox', { name: m.boxReply })).toBeFocused()
  await page.keyboard.type('Yes, this week')
  await page.keyboard.press('Control+Enter')
  await expect.poll(() => last('vault_comments')).toMatchObject({ user_id: ME, parent_id: C1, body: 'Yes, this week' })
  await expect(talk(page).getByTestId('comment-thread').first()).toContainText('Yes, this week')
  const mine = talk(page).locator('[data-testid="vault-comment"][data-mine="true"]')
  await expect(mine.getByTestId('comment-author')).toHaveText(m.you)

  // An edit keeps what I'd started writing, and a double press on Save doesn't post it.
  await talk(page).getByRole('textbox', { name: m.boxNew }).fill('maybe we sho')
  await mine.getByRole('button', { name: m.editThis('Yes, this week') }).click()
  await talk(page).getByRole('textbox', { name: m.editing }).fill('Yes, today')
  await talk(page).getByRole('button', { name: m.save }).dblclick()
  await expect(mine.getByTestId('comment-body')).toHaveText('Yes, today')
  await expect(mine).toContainText(m.edited)
  await expect(talk(page).getByRole('textbox', { name: m.boxNew })).toHaveValue('maybe we sho')
  await expect(mine).toHaveCount(1)

  await mine.getByRole('button', { name: m.deleteThis('Yes, today') }).click()
  await expect(mine).toHaveCount(0)
  await expect(talk(page).getByTestId('undo-button')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(mine).toHaveCount(1)
})

test('deleting the last reply under a deleted comment still leaves its Undo', async ({ page }) => {
  server.seed('vault_comments', [
    { id: 'c-gone', user_id: MEGAN, item_id: 'v-1', bucket_id: 'b-web', parent_id: null, author_name: 'Megan', body: 'Never mind', created_at: '2026-11-06T07:00:00Z', deleted_at: '2026-11-06T08:00:00Z' },
    { id: 'c-mine', user_id: ME, item_id: 'v-1', bucket_id: 'b-web', parent_id: 'c-gone', body: 'I liked it', created_at: '2026-11-06T07:30:00Z' },
  ])
  await page.goto(`/vault?bucket=b-web&item=v-1&comment=c-mine`)
  await talk(page).getByRole('button', { name: m.deleteThis('I liked it') }).click()
  await expect(talk(page).getByTestId('undo-button')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#comment-c-mine')).toBeVisible()
  await expect(talk(page).getByTestId('undo-button')).toHaveCount(0)
})

test('the item editor has its comments in a fold-out at the bottom, seen only once opened, apart from Save', async ({ page }) => {
  await page.goto('/vault?bucket=b-web')
  await page.getByRole('button', { name: msg.vault.open('New header'), exact: true }).click()
  const fold = page.getByRole('dialog', { name: msg.vault.itemEditor.heading }).getByTestId('vault-item-talk')
  await expect(fold.getByTestId('fold-header')).toHaveText(`${m.fold(2)} ${m.foldNew}`)
  await fold.getByTestId('fold-header').click()
  await expect(fold.getByTestId('comment-thread')).toHaveText([/Or blue/, /Make it smaller/])
  await expect(fold.getByTestId('fold-header')).toHaveText(m.fold(2))
  await expect.poll(() => last('notifications')).toMatchObject({ id: 'n-1', read_at: expect.any(String) })
  // The newest comment and the writing box are in view without scrolling, and sending leaves the item's own window open and unsaved.
  await expect(fold.getByTestId('vault-comment').first()).toBeInViewport({ ratio: 1 })
  await expect(fold.getByRole('textbox', { name: m.boxNew })).toBeInViewport({ ratio: 1 })
  await fold.getByRole('textbox', { name: m.boxNew }).fill('Blue it is')
  await fold.getByRole('button', { name: m.send }).click()
  await expect.poll(() => last('vault_comments')).toMatchObject({ item_id: 'v-1', body: 'Blue it is' })
  await expect(fold.getByTestId('comment-thread').first()).toContainText('Blue it is')
  expect(server.written('vault_items')).toHaveLength(0)
})

test('items in a shared bucket show their comments and what’s new; the sort is remembered; an empty comment is refused', async ({ page }) => {
  await page.goto('/vault?bucket=b-web')
  await page.getByRole('button', { name: m.open('New header', 2, true) }).click()
  const threads = talk(page).getByTestId('comment-thread')
  await expect(threads).toHaveText([/Or blue/, /Make it smaller/])
  await talk(page).getByRole('button', { name: m.sorts.oldest }).click()
  await expect(threads).toHaveText([/Make it smaller/, /Or blue/])
  await talk(page).getByRole('button', { name: m.send }).click()
  await expect(talk(page).getByTestId('field-error')).toHaveText(m.needed)
  await expect(talk(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Escape')
  // Seen now, so no longer new.
  await page.getByRole('button', { name: m.open('New header', 2, false) }).click()
  await expect(threads).toHaveText([/Make it smaller/, /Or blue/])

  await page.goto('/vault?bucket=bucket-1')
  await expect(page.getByTestId('vault-item')).toBeVisible()
  await expect(page.getByTestId('vault-item-comments')).toHaveCount(0)
})
