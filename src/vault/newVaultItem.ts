// A new Vault item's row (SPEC §5 The Vault), the same from every way in: the app's actions and the assistant
// connector (SPEC §10). Pure: no database.
import type { VaultItemRow } from '@/sync/types'
import { clampRating } from '@/vault/rules'
import { clipTitle } from '@/lib/titles'

/** A new Vault item as Capture, Orphans, a bucket's add box or an assistant gives it. */
export type VaultItemDraft = Partial<Pick<VaultItemRow, 'notes' | 'rating' | 'link' | 'important'>> & { title: string }

/** The row for a new item in a bucket. Null when it has no name. */
export function newVaultItem(bucketId: string, draft: VaultItemDraft, userId: string, now = new Date()): VaultItemRow | null {
  const title = clipTitle(draft.title)
  if (!title) return null
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    bucket_id: bucketId,
    title,
    notes: draft.notes?.trim() || null,
    rating: clampRating(draft.rating),
    link: draft.link?.trim() || null,
    checked: false,
    important: !!draft.important,
    // Set here too, so items keep the order they were added in before they reach the server.
    created_at: now.toISOString(),
    deleted_at: null,
  }
}
