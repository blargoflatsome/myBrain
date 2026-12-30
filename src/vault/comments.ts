// SPEC §5 The Vault, Comments: how an item's comments are grouped into threads and sorted, who liked each one, and
// what an item's Comments button says.
import type { NotificationRow, VaultCommentLikeRow, VaultCommentRow } from '@/sync/types'

/** The longest comment (the database's limit too). */
export const COMMENT_MAX = 2000
export type CommentSort = 'newest' | 'oldest'

export interface CommentThread {
  id: string
  /** Null when it was deleted but has replies: they keep their place under "Comment deleted". */
  comment: VaultCommentRow | null
  /** Oldest first. */
  replies: VaultCommentRow[]
}

const at = (c: VaultCommentRow) => c.created_at ?? ''
const byTime = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * An item's comments (deleted rows included) as threads. Newest first goes by the latest comment or reply, so a new
 * reply is never buried under an old comment; oldest first goes by when each thread started. `keep`: threads shown
 * even with nothing left in them, because the Undo of a reply stands there.
 */
export function commentThreads(rows: readonly VaultCommentRow[], sort: CommentSort, keep: readonly string[] = []): CommentThread[] {
  const replies = new Map<string, VaultCommentRow[]>()
  for (const r of rows) if (r.parent_id && !r.deleted_at) replies.set(r.parent_id, [...(replies.get(r.parent_id) ?? []), r])
  const byId = new Map(rows.map((r) => [r.id, r]))
  const ids = new Set([...rows.filter((r) => !r.parent_id && !r.deleted_at).map((r) => r.id), ...replies.keys(), ...keep])
  const threads = [...ids].map((id) => {
    const start = byId.get(id)
    const own = (replies.get(id) ?? []).sort((a, b) => byTime(at(a), at(b)) || byTime(a.id, b.id))
    // A deleted comment may be gone from this device altogether; its first reply then says when the thread was.
    const first = start ?? own[0] ?? rows.find((r) => r.parent_id === id)
    const started = first ? at(first) : ''
    const latest = own.length ? at(own.at(-1)!) : started
    return { id, comment: start && !start.deleted_at ? start : null, replies: own, started, latest: latest > started ? latest : started }
  })
  threads.sort((a, b) => (sort === 'newest' ? byTime(b.latest, a.latest) : byTime(a.started, b.started)) || byTime(a.id, b.id))
  return threads.map(({ id, comment, replies: own }) => ({ id, comment, replies: own }))
}

/** Who likes a comment, me first. */
export function likesOf(likes: readonly VaultCommentLikeRow[], commentId: string, me: string): VaultCommentLikeRow[] {
  return likes.filter((l) => l.comment_id === commentId && !l.deleted_at).sort((a, b) => Number(b.user_id === me) - Number(a.user_id === me))
}

const isCommentAlert = (n: NotificationRow) => n.kind === 'vault_comment' || n.kind === 'vault_reply'

/** My alerts not yet seen about these comments (each one's item_id is its comment). */
export function unseenAlerts(alerts: readonly NotificationRow[], comments: readonly VaultCommentRow[]): NotificationRow[] {
  const ids = new Set(comments.map((c) => c.id))
  return alerts.filter((n) => isCommentAlert(n) && !n.read_at && !!n.item_id && ids.has(n.item_id))
}
