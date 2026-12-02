// The Vault rules (SPEC §5 The Vault): bucket order, items in a bucket, check-off, links.
import type { VaultBucketRow, VaultItemRow } from '@/sync/types'
import { fold } from '@/search/search'
import { plainText } from '@/journal/body'

/** Buckets as they're always listed (SPEC §5 The Vault): my default first, then starred, then the rest, each group A to Z. */
export function activeBuckets(buckets: VaultBucketRow[]): VaultBucketRow[] {
  return buckets
    .filter((b) => !b.deleted_at)
    .sort(
      (a, b) =>
        Number(!!b.is_default) - Number(!!a.is_default) ||
        Number(!!b.starred) - Number(!!a.starred) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    )
}

/** How a bucket's items can be sorted (SPEC §5 The Vault, Sort and find in a bucket). */
export const BUCKET_SORTS = ['oldest', 'newest', 'az', 'rated'] as const
export type BucketSort = (typeof BUCKET_SORTS)[number]

const byAdded = (a: VaultItemRow, b: VaultItemRow) => (a.created_at ?? '').localeCompare(b.created_at ?? '')
const ORDER: Record<BucketSort, (a: VaultItemRow, b: VaultItemRow) => number> = {
  oldest: byAdded,
  newest: (a, b) => byAdded(b, a),
  az: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || byAdded(a, b),
  // Unrated items follow the rated ones, newest first: ratings are optional (SPEC §5 The Vault).
  rated: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byAdded(b, a),
}

/**
 * A bucket's items (SPEC §5 The Vault): Important ones first, then in the chosen order (the order they were added, by
 * default); in a checklist bucket, checked items go to the bottom whatever the sort.
 */
export function itemsInBucket(items: VaultItemRow[], bucket: VaultBucketRow, sort: BucketSort = 'oldest'): VaultItemRow[] {
  const rank = (i: VaultItemRow) => (bucket.checkable && i.checked ? 2 : i.important ? 0 : 1)
  return items
    .filter((i) => i.bucket_id === bucket.id && !i.deleted_at)
    .sort((a, b) => rank(a) - rank(b) || ORDER[sort](a, b))
}

/** The sorts that make sense for these items: Best rated only once one of them has a rating. */
export function bucketSorts(items: VaultItemRow[]): BucketSort[] {
  return items.some((i) => i.rating) ? [...BUCKET_SORTS] : BUCKET_SORTS.filter((s) => s !== 'rated')
}

/** Items matching every word typed in Find in this bucket, like Search (title and notes, any case or accent). */
export function findInBucket(items: VaultItemRow[], query: string): VaultItemRow[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return items
  return items.filter((i) => {
    const text = fold(`${i.title}\n${plainText(i.notes ?? '')}`)
    return words.every((w) => text.includes(w))
  })
}

/** Find in this bucket shows once a bucket has more than this many items. */
export const FIND_IN_BUCKET_FROM = 16

export function checkedItems(items: VaultItemRow[], bucket: VaultBucketRow): VaultItemRow[] {
  return bucket.checkable ? items.filter((i) => i.bucket_id === bucket.id && !i.deleted_at && i.checked) : []
}

const URLISH = /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/

/** Where a link or address opens: a web address opens as is; anything else is looked up in maps. */
export function linkTarget(link: string): { href: string; kind: 'web' | 'map' } {
  const text = link.trim()
  if (/^https?:\/\//i.test(text)) return { href: text, kind: 'web' }
  if (URLISH.test(text)) return { href: `https://${text}`, kind: 'web' }
  return { href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`, kind: 'map' }
}

/** A short label for a link: the site name for web addresses, the address itself otherwise. */
export function linkLabel(link: string): string {
  const target = linkTarget(link)
  if (target.kind === 'map') return link.trim()
  try {
    return new URL(target.href).hostname.replace(/^www\./, '')
  } catch {
    return link.trim()
  }
}

export function clampRating(value: number | null | undefined): number | null {
  if (!value) return null
  return Math.min(5, Math.max(1, Math.round(value)))
}

/** Up to this many buckets are chips; more become a dropdown (SPEC §5 Forms, user 2026-11-12). */
export const BUCKET_CHIPS_MAX = 10
