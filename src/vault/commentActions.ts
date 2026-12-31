// Writing comments on shared Vault items (SPEC §5 The Vault, Comments). They queue offline like everything else; the
// server adds the names and alerts the others.
import type { VaultCommentRow, VaultItemRow } from '@/sync/types'
import { removeWithUndo, type ActionContext } from '@/sync/actions'
import { getRow } from '@/sync/db'
import { fixedId } from '@/sync/ids'
import { COMMENT_MAX } from '@/vault/comments'

export function commentActions({ ready }: ActionContext) {
  /** Add a comment, or a reply to one (`parentId`). Returns null when there's nothing written. */
  async function addComment(item: Pick<VaultItemRow, 'id' | 'bucket_id'>, text: string, parentId: string | null = null, now = new Date()): Promise<VaultCommentRow | null> {
    const { engine: e, uid } = ready()
    const body = text.trim().slice(0, COMMENT_MAX)
    if (!body) return null
    return e.save('vault_comments', {
      id: crypto.randomUUID(),
      user_id: uid,
      item_id: item.id,
      bucket_id: item.bucket_id,
      parent_id: parentId,
      body,
      created_at: now.toISOString(),
      deleted_at: null,
    })
  }

  async function editComment(id: string, text: string, now = new Date()) {
    const body = text.trim().slice(0, COMMENT_MAX)
    if (!body) return
    await ready().engine.patch('vault_comments', id, (fresh) => (fresh.body === body ? null : { body, edited_at: now.toISOString() }))
  }

  /** Delete my comment. Returns its Undo (SPEC §2). */
  const deleteComment = (id: string) => removeWithUndo(ready, 'vault_comments', [id])

  /** Like a comment, or take my like back. My like's id is made from the two ids, so every device writes one row. */
  async function toggleCommentLike(comment: VaultCommentRow) {
    const { engine: e, uid, local } = ready()
    const id = fixedId(comment.id, uid.slice(-12))
    const mine = await getRow(local, 'vault_comment_likes', id, { includeDeleted: true })
    if (mine) await e.patch('vault_comment_likes', id, (fresh) => ({ deleted_at: fresh.deleted_at ? null : new Date().toISOString() }))
    else await e.save('vault_comment_likes', { id, user_id: uid, comment_id: comment.id, bucket_id: comment.bucket_id, deleted_at: null })
  }

  return { addComment, editComment, deleteComment, toggleCommentLike }
}
