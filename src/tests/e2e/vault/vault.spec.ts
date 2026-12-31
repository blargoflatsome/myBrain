import { expect, test } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { goTo, expectPath, openAt } from '../support/nav'
import { messages as msg } from '../../../messages'

test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

const NOW = new Date('2026-11-10T14:00:00Z')

let server: FakeSupabase

const open = openAt(NOW)

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
})

test.describe('Spec §5 The Vault', () => {
  test('the Vault lists my buckets; inside one I can add items and check them off', async ({ page }) => {
    await open(page, '/')
    await goTo(page, 'The Vault')
    await expect(page.getByTestId('vault-bucket')).toHaveText([/Places to go/, /Restaurant reviews/, /Shopping list\s*0 items/])
    await page.getByRole('button', { name: /^Shopping list/ }).click()

    const add = page.getByRole('textbox', { name: 'Add to Shopping list' })
    for (const title of ['Milk', 'Eggs', 'Bread']) {
      await add.fill(title)
      await add.press('Enter')
    }
    await expect(page.getByTestId('vault-item')).toHaveText(['Milk', 'Eggs', 'Bread'])
    await page.getByRole('checkbox', { name: 'Check off Milk' }).click()
    await expect(page.getByTestId('vault-item')).toHaveText(['Eggs', 'Bread', /Milk/])
    await expect.poll(() => server.lastWrite('vault_items')).toMatchObject({ title: 'Milk', checked: true })

    await page.getByRole('button', { name: msg.vault.clearChecked }).click()
    await expect(page.getByTestId('vault-item')).toHaveText(['Eggs', 'Bread'])
    await expect(page.getByTestId('undo-line')).toContainText(msg.undo.clearedChecked(1))
    await expect.poll(() => server.lastWrite('vault_items')).toMatchObject({ title: 'Milk', deleted_at: expect.any(String) })
  })

  test('an item can have a star rating, a link or address and notes (no tags)', async ({ page }) => {
    server.seed('vault_items', [{ id: 'v1', bucket_id: 'bucket-1', title: 'Luigi’s', notes: null }])
    await open(page, '/vault?bucket=bucket-1')
    await page.getByRole('button', { name: 'Open Luigi’s' }).click()
    const dialog = page.getByRole('dialog', { name: msg.vault.itemEditor.heading })
    await dialog.getByText(msg.forms.moreOptions).click()
    await dialog.getByRole('radio', { name: '4 stars' }).click()
    await dialog.getByLabel(msg.vault.itemEditor.link).fill('luigis.example.com/menu')
    await dialog.getByRole('textbox', { name: msg.capture.notesLabel }).fill('Great carbonara')
    await expect(dialog.getByRole('combobox', { name: msg.tags.add })).toHaveCount(0)
    await dialog.getByRole('button', { name: msg.capture.save }).click()

    await expect.poll(() => server.lastWrite('vault_items')).toMatchObject({ rating: 4, link: 'luigis.example.com/menu', notes: '<p>Great carbonara</p>' })
    const item = page.getByTestId('vault-item')
    await expect(item.getByRole('img', { name: '4 of 5 stars' })).toBeVisible()
    await expect(item.getByRole('link', { name: 'Open link: luigis.example.com' })).toHaveAttribute('href', 'https://luigis.example.com/menu')
  })

  test('the Important star puts an item first; Sort orders the rest and is remembered (SPEC §5 The Vault)', async ({ page }) => {
    server.seed('vault_items', [
      { id: 'v1', bucket_id: 'bucket-1', title: 'Banana bread', created_at: '2026-11-01T00:00:00Z' },
      { id: 'v2', bucket_id: 'bucket-1', title: 'Apple pie', created_at: '2026-11-02T00:00:00Z' },
      { id: 'v3', bucket_id: 'bucket-1', title: 'Cherry tart', created_at: '2026-11-03T00:00:00Z' },
    ])
    await open(page, '/vault?bucket=bucket-1')
    const items = page.getByTestId('vault-item')
    await expect(items).toHaveText(['Banana bread', 'Apple pie', 'Cherry tart'])

    await page.getByRole('button', { name: msg.important.label('Cherry tart') }).click()
    await expect(page.getByRole('button', { name: msg.important.label('Cherry tart') })).toHaveAttribute('aria-pressed', 'true')
    await expect(items).toHaveText(['Cherry tart', 'Banana bread', 'Apple pie'])
    await expect.poll(() => server.lastWrite('vault_items')).toMatchObject({ id: 'v3', important: true })

    await page.getByTestId('vault-sort').getByRole('button', { name: msg.vault.sorts.az }).click()
    await expect(items).toHaveText(['Cherry tart', 'Apple pie', 'Banana bread'])
    await expect(page.getByTestId('vault-sorted')).toHaveText(msg.vault.sorted(msg.vault.sorts.az, 3))
    await page.reload()
    await expect(items).toHaveText(['Cherry tart', 'Apple pie', 'Banana bread'])

    // The editor's star, at the title's left, is saved with the item.
    await page.getByRole('button', { name: 'Open Apple pie' }).click()
    const dialog = page.getByRole('dialog', { name: msg.vault.itemEditor.heading })
    await dialog.getByRole('button', { name: msg.important.label('Apple pie') }).click()
    await dialog.getByRole('button', { name: msg.vault.itemEditor.save }).click()
    await expect.poll(() => server.lastWrite('vault_items')).toMatchObject({ id: 'v2', important: true })
    await expect(items).toHaveText(['Apple pie', 'Cherry tart', 'Banana bread'])
  })

  test('buckets can be added from the page (taking their place A to Z), renamed and made into a checklist', async ({ page }) => {
    await open(page, '/vault')
    await page.getByRole('textbox', { name: msg.vault.newBucketName }).fill('Books')
    await page.getByRole('button', { name: msg.vault.createBucket }).click()
    await expect(page.getByRole('textbox', { name: msg.vault.newBucketName })).toHaveValue('')
    await expect(page.getByTestId('vault-bucket')).toHaveText([/Books/, /Places to go/, /Restaurant reviews/, /Shopping list/])

    await page.getByRole('button', { name: /^Books/ }).click()
    await page.getByRole('button', { name: msg.vault.settings }).click()
    const dialog = page.getByRole('dialog', { name: msg.vault.settings })
    await dialog.getByLabel(msg.tagsPage.editor.name).fill('Books to read')
    await dialog.getByRole('checkbox', { name: /Items can be checked off/ }).check()
    await dialog.getByTestId('bucket-on-profile').check()
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect(page.getByRole('heading', { name: 'Books to read', level: 1 })).toBeVisible()
    await expect.poll(() => server.lastWrite('vault_buckets')).toMatchObject({ name: 'Books to read', checkable: true, on_profile: true })
  })

  test('my default bucket is listed first, above favorites, and is the one Capture picks (SPEC §5 Default bucket)', async ({ page }) => {
    server.seed('vault_buckets', [{ id: 'b-z', name: 'Zoo trips', position: 9, checkable: false, starred: true }])
    await open(page, '/vault')
    await page.getByRole('button', { name: /^Restaurant reviews/ }).click()
    await page.getByRole('button', { name: msg.vault.settings }).click()
    const dialog = page.getByRole('dialog', { name: msg.vault.settings })
    await dialog.getByTestId('bucket-default-check').check()
    await dialog.getByRole('button', { name: msg.capture.save }).click()
    await expect.poll(() => server.lastWrite('vault_buckets')).toMatchObject({ name: 'Restaurant reviews', is_default: true })

    await page.getByRole('button', { name: msg.vault.back }).click()
    await expect(page.getByTestId('vault-bucket')).toHaveText([/Restaurant reviews/, /Zoo trips/, /Places to go/, /Shopping list/])
    await page.goto('/capture')
    await page.getByRole('group', { name: msg.capture.whereHeading }).getByRole('button', { name: msg.capture.destinations.vault, exact: true }).click()
    await expect(page.getByTestId('bucket-choice').getByRole('button', { name: 'Restaurant reviews' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('buckets are always favorites first, then A to Z, with nothing to drag', async ({ page }) => {
    server.seed('vault_buckets', [{ id: 'b-z', name: 'Zoo trips', position: 9, checkable: false, starred: true }])
    await open(page, '/vault')
    await expect(page.getByTestId('vault-bucket')).toHaveText([/Zoo trips/, /Places to go/, /Restaurant reviews/, /Shopping list/])
    await expect(page.getByRole('button', { name: /^Reorder/ })).toHaveCount(0)
    // Starring one moves it up with the favorites.
    await page.getByRole('button', { name: /^Shopping list/ }).click()
    await page.getByRole('button', { name: 'Star Shopping list' }).click()
    await expect(page.getByRole('button', { name: 'Unstar Shopping list' })).toBeVisible()
    await expect.poll(() => server.written('vault_buckets').some((b) => b.name === 'Shopping list' && b.starred)).toBe(true)
    await page.goto('/vault')
    await expect(page.getByTestId('vault-bucket')).toHaveText([/Shopping list/, /Zoo trips/, /Places to go/, /Restaurant reviews/])
  })

  test('deleting a bucket says how many items go with it, then deletes them', async ({ page }) => {
    server.seed('vault_items', [
      { id: 'v1', bucket_id: 'bucket-2', title: 'Beach' },
      { id: 'v2', bucket_id: 'bucket-2', title: 'Museum' },
    ])
    await open(page, '/vault?bucket=bucket-2')
    await page.getByRole('button', { name: msg.vault.settings }).click()
    await page.getByRole('dialog', { name: msg.vault.settings }).getByRole('button', { name: msg.vault.bucketEditor.delete }).click()
    const confirm = page.getByRole('alertdialog', { name: msg.vault.confirmBucketDelete.heading })
    await expect(confirm).toContainText(msg.vault.confirmBucketDelete.body('Places to go', 2))
    await confirm.getByRole('button', { name: msg.vault.confirmBucketDelete.confirm }).click()
    await expect(page.getByTestId('vault-bucket')).toHaveCount(2)
    await expect.poll(() => server.written('vault_items').filter((i) => i.deleted_at).length).toBe(2)
    await expect.poll(() => server.lastWrite('vault_buckets')).toMatchObject({ id: 'bucket-2', deleted_at: expect.any(String) })
  })
})

test.describe('Spec §5 The Vault, Shared Vaults', () => {
  const ALICE = '22222222-2222-4222-8222-222222222222'
  const BOB = '33333333-3333-4333-8333-333333333333'
  const rpc = (name: string) => server.rpcArgs.filter((c) => c.name === name)

  test('I share a bucket with a connection, or stop, from Bucket settings; deleting it warns it goes for everyone', async ({ page }) => {
    server.rpcResults.my_connections = [
      { friend_id: ALICE, display_name: 'Alice Able', avatar_url: null, since: '2026-11-01T00:00:00Z' },
      { friend_id: BOB, display_name: 'Bob Baker', avatar_url: null, since: '2026-11-01T00:00:00Z' },
    ]
    server.seed('vault_shares', [{ id: 's-bob', bucket_id: 'bucket-0', member: BOB }])
    await open(page, '/vault')
    await expect(page.getByRole('button', { name: /^Shopping list/ }).getByTestId('bucket-sharing-line')).toHaveText(msg.vault.sharedWithCount(1))
    await page.getByRole('button', { name: /^Shopping list/ }).click()
    await page.getByTestId('bucket-settings').click()
    const sharing = page.getByRole('dialog', { name: msg.vault.settings }).getByTestId('bucket-sharing')
    await expect(sharing.getByTestId('bucket-member')).toHaveText([/Bob Baker/])
    // Only connections not already on it are offered.
    await expect(sharing.getByTestId('bucket-share-option')).toHaveText([/Alice Able/])
    await sharing.getByRole('button', { name: msg.vault.bucketEditor.shareWith('Alice Able') }).click()
    await expect.poll(() => rpc('share_vault_bucket')[0]?.args).toEqual({ bucket: 'bucket-0', friend: ALICE })
    await expect(sharing).toBeFocused()
    await sharing.getByRole('button', { name: msg.vault.bucketEditor.stopSharingWith('Bob Baker') }).click()
    await expect.poll(() => rpc('unshare_vault_bucket')[0]?.args).toEqual({ bucket: 'bucket-0', friend: BOB })
    await page.getByRole('dialog', { name: msg.vault.settings }).getByRole('button', { name: msg.vault.bucketEditor.delete }).click()
    await expect(page.getByRole('alertdialog')).toContainText(msg.vault.confirmBucketDelete.bodyShared('Shopping list', 1))
  })

  test('a bucket shared with me shows who shared it and who added what; my star is mine; I can leave it', async ({ page }) => {
    server.seed('vault_buckets', [
      { id: 'b-shared', user_id: ALICE, name: 'Groceries', position: 0, checkable: true, starred: true },
      { id: 'b-not-mine', user_id: ALICE, name: 'Gift ideas', position: 1, checkable: false, starred: false },
    ])
    server.seed('vault_shares', [{ id: 's-me', user_id: ALICE, bucket_id: 'b-shared', member: '11111111-1111-4111-8111-111111111111' }])
    server.seed('vault_items', [
      { id: 'v-1', user_id: ALICE, bucket_id: 'b-shared', title: 'Milk', added_by: BOB, checked: false },
      { id: 'v-2', user_id: ALICE, bucket_id: 'b-shared', title: 'Eggs', added_by: ALICE, checked: false },
    ])
    server.rpcResults.vault_people = [
      { bucket_id: 'b-shared', person: ALICE, display_name: 'Alice Able', is_owner: true },
      { bucket_id: 'b-shared', person: BOB, display_name: null, is_owner: false },
    ]
    const picture = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='
    server.rpcResults.my_connections = [{ friend_id: ALICE, display_name: 'Alice Able', avatar_url: picture, since: '2026-11-01T00:00:00Z' }]
    await open(page, '/vault')
    // A bucket of Alice's that isn't shared with me never shows.
    await expect(page.getByTestId('vault-bucket')).toHaveCount(4)
    const row = page.getByRole('button', { name: /^Groceries/ })
    await expect(row.getByTestId('bucket-sharing-line')).toHaveText(msg.vault.sharedBy('Alice Able'))
    await row.click()
    // Bob isn't my connection, so he's "someone".
    await expect(page.getByTestId('vault-item').filter({ hasText: 'Milk' }).getByTestId('vault-added-by')).toHaveText(msg.vault.addedBy(msg.vault.someone))
    await expect(page.getByTestId('vault-item').filter({ hasText: 'Eggs' }).getByTestId('vault-added-by')).toHaveText(msg.vault.addedBy('Alice Able'))
    // Alice's picture beside her name; the plain person icon for someone I'm not connected with.
    const addedBy = (title: string) => page.getByTestId('vault-item').filter({ hasText: title }).getByTestId('vault-added-by')
    await expect(addedBy('Eggs').getByTestId('avatar-picture')).toHaveAttribute('src', picture)
    await expect(addedBy('Milk').getByTestId('avatar-icon')).toBeVisible()
    // Alice starred it, but that's her star: mine starts off, and starring saves my own.
    const starBtn = page.getByRole('button', { name: msg.vault.star('Groceries') })
    await expect(starBtn).toHaveAttribute('aria-pressed', 'false')
    await starBtn.click()
    await expect.poll(() => server.lastWrite('vault_stars')).toMatchObject({ bucket_id: 'b-shared', deleted_at: null })
    expect(server.written('vault_buckets')).toEqual([])
    // Settings for someone else's list: only Leave.
    await page.getByTestId('bucket-settings').click()
    const leave = page.getByRole('alertdialog', { name: msg.vault.memberSettings.heading })
    await expect(leave).toContainText(msg.vault.memberSettings.about('Alice Able'))
    await leave.getByRole('button', { name: msg.vault.memberSettings.leave }).click()
    await expect.poll(() => rpc('leave_vault_bucket')[0]?.args).toEqual({ bucket: 'b-shared' })
    await expectPath(page, '/vault')
  })
})
