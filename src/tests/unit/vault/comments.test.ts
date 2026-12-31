import { describe, expect, it } from 'vitest'
import type { VaultCommentRow } from '@/sync/types'
import { commentThreads } from '@/vault/comments'

const c = (id: string, minute: number, extra: Partial<VaultCommentRow> = {}): VaultCommentRow => ({
  id, user_id: 'megan', item_id: 'i1', bucket_id: 'b1', parent_id: null, body: id, created_at: `2026-12-30T10:${String(minute).padStart(2, '0')}:00Z`, deleted_at: null, ...extra,
})
const shape = (rows: VaultCommentRow[], sort: 'newest' | 'oldest') => commentThreads(rows, sort).map((t) => [t.comment?.id ?? 'gone', ...t.replies.map((r) => r.id)])

describe('SPEC §5 The Vault, Comments: threads and sorting', () => {
  const rows = [c('a', 1), c('b', 2), c('d', 3), c('a2', 9, { parent_id: 'a' }), c('a1', 4, { parent_id: 'a' })]

  it('newest first goes by the latest comment or reply; replies always read oldest first', () => {
    expect(shape(rows, 'newest')).toEqual([['a', 'a1', 'a2'], ['d'], ['b']])
  })

  it('oldest first goes by when each thread started', () => {
    expect(shape(rows, 'oldest')).toEqual([['a', 'a1', 'a2'], ['b'], ['d']])
  })

  it('a deleted comment keeps its place while it has replies, even once its row is gone; without replies it goes', () => {
    const gone = [c('a', 1, { deleted_at: 'x' }), c('a1', 4, { parent_id: 'a' }), c('b', 2, { deleted_at: 'x' }), c('z1', 5, { parent_id: 'purged' })]
    expect(shape(gone, 'oldest')).toEqual([['gone', 'a1'], ['gone', 'z1']])
  })
})
