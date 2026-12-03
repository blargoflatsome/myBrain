import { describe, expect, it } from 'vitest'
import type { VaultBucketRow } from '@/sync/types'
import { favoriteBuckets } from '@/dashboard/stats'

describe('Spec §5 The Vault: favorite buckets on the Dashboard', () => {
  it('each starred bucket, A to Z', () => {
    const buckets: VaultBucketRow[] = [
      { id: 'b2', name: 'Books', position: 1, starred: true, deleted_at: null },
      { id: 'b1', name: 'Shopping', position: 0, starred: true, deleted_at: null },
      { id: 'b3', name: 'Ideas', position: 2, starred: false, deleted_at: null },
    ]
    const out = favoriteBuckets(buckets)
    expect(out.map((f) => f.name)).toEqual(['Books', 'Shopping'])
  })

})
