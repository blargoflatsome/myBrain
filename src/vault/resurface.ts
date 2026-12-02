// Bringing Vault items back (SPEC §5 Dashboard From the Vault, Orphans Tidy up the Vault): old items come back one at
// a time, so nothing is lost and nothing has to be sorted. Buckets whose items can be checked off are lists (the
// Shopping list), not thoughts, so their items never come back.
import type { VaultBucketRow, VaultItemRow } from '@/sync/types'

const DAY = 86_400_000
/** An item added in the last 14 days is still fresh: From the Vault leaves it alone. */
export const FRESH_DAYS = 14
/** Kept from From the Vault: not brought back again for 60 days. */
export const KEEP_DAYS = 60
/** Tidy up shows items nobody has touched (added, edited or kept) in 90 days. */
export const STALE_DAYS = 90

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0)
const listBuckets = (buckets: VaultBucketRow[]) => new Set(buckets.filter((b) => b.checkable).map((b) => b.id))

/** Items From the Vault can bring back, the one waiting longest first (since it was last kept, or added). */
export function resurfaceQueue(items: VaultItemRow[], buckets: VaultBucketRow[], now: Date): VaultItemRow[] {
  const lists = listBuckets(buckets)
  const known = new Set(buckets.filter((b) => !b.deleted_at).map((b) => b.id))
  const at = now.getTime()
  const waiting = (i: VaultItemRow) => time(i.resurfaced_at) || time(i.created_at)
  return items
    .filter(
      (i) =>
        !i.deleted_at &&
        known.has(i.bucket_id) &&
        !lists.has(i.bucket_id) &&
        at - time(i.created_at) > FRESH_DAYS * DAY &&
        at - time(i.resurfaced_at) > KEEP_DAYS * DAY,
    )
    .sort((a, b) => waiting(a) - waiting(b) || a.id.localeCompare(b.id))
}

/** Items nobody has touched in 90 days (not added, edited or kept), oldest first, for Tidy up the Vault. */
export function staleItems(items: VaultItemRow[], buckets: VaultBucketRow[], now: Date): VaultItemRow[] {
  const lists = listBuckets(buckets)
  const known = new Set(buckets.filter((b) => !b.deleted_at).map((b) => b.id))
  const touched = (i: VaultItemRow) => Math.max(time(i.created_at), time(i.updated_at), time(i.resurfaced_at))
  return items
    .filter((i) => !i.deleted_at && known.has(i.bucket_id) && !lists.has(i.bucket_id) && now.getTime() - touched(i) > STALE_DAYS * DAY)
    .sort((a, b) => touched(a) - touched(b) || a.id.localeCompare(b.id))
}
