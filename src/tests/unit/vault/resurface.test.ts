import { describe, expect, it } from 'vitest'
import type { VaultBucketRow, VaultItemRow } from '@/sync/types'
import { resurfaceQueue, staleItems } from '@/vault/resurface'

const NOW = new Date('2026-12-01T12:00:00Z')
const ideas: VaultBucketRow = { id: 'ideas', name: 'Ideas', position: 0, deleted_at: null }
const shopping: VaultBucketRow = { id: 'shop', name: 'Shopping list', position: 1, checkable: true, deleted_at: null }
const item = (id: string, created: string, extra: Partial<VaultItemRow> = {}): VaultItemRow => ({ id, bucket_id: 'ideas', title: id, created_at: created, updated_at: created, deleted_at: null, ...extra })

describe('SPEC §5 Dashboard, From the Vault: which item comes back', () => {
  it('not fresh, not kept lately, not in a list bucket; the one waiting longest first', () => {
    const items = [
      item('new', '2026-11-25T00:00:00Z'), // added 6 days ago: still fresh
      item('kept', '2026-01-01T00:00:00Z', { resurfaced_at: '2026-11-01T00:00:00Z' }), // kept 30 days ago
      item('milk', '2026-01-01T00:00:00Z', { bucket_id: 'shop' }),
      item('may', '2026-05-01T00:00:00Z'),
      item('march', '2026-03-01T00:00:00Z'),
      item('keptLongAgo', '2025-01-01T00:00:00Z', { resurfaced_at: '2026-04-01T00:00:00Z' }),
      item('gone', '2026-01-01T00:00:00Z', { deleted_at: 'x' }),
    ]
    expect(resurfaceQueue(items, [ideas, shopping], NOW).map((i) => i.id)).toEqual(['march', 'keptLongAgo', 'may'])
  })
})

describe('SPEC §5 Orphans, Tidy up the Vault: items untouched for 90 days', () => {
  it('not added, edited or kept in 90 days, oldest first; list buckets left out', () => {
    const items = [
      item('old', '2026-01-01T00:00:00Z'),
      item('edited', '2026-01-01T00:00:00Z', { updated_at: '2026-11-20T00:00:00Z' }),
      item('kept', '2026-01-01T00:00:00Z', { resurfaced_at: '2026-10-01T00:00:00Z' }),
      item('older', '2025-06-01T00:00:00Z'),
      item('milk', '2025-01-01T00:00:00Z', { bucket_id: 'shop' }),
    ]
    expect(staleItems(items, [ideas, shopping], NOW).map((i) => i.id)).toEqual(['older', 'old'])
  })
})
