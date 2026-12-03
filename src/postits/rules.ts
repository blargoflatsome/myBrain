// Post Its (SPEC §5 Quick capture and Dashboard): sticky notes for quick reminders and scratch ideas.
import type { PostItColor, PostItRow } from '@/sync/types'
import { normalizeBody } from '@/journal/body'

// Pink was removed as a choice (user, 2026-11-10); notes made pink before still show pink.
export const POST_IT_COLORS: PostItColor[] = ['yellow', 'blue', 'green']
export const DEFAULT_POST_IT_COLOR: PostItColor = 'yellow'

/** Notes to show, front first: by position, then newest. Removed notes are left out. */
export function boardOrder(notes: PostItRow[]): PostItRow[] {
  return notes
    .filter((n) => !n.deleted_at)
    .sort((a, b) => a.position - b.position || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
}

/** Where a new note goes: in front of every other note. */
export function frontPosition(notes: PostItRow[]): number {
  const live = notes.filter((n) => !n.deleted_at)
  return live.length ? Math.min(...live.map((n) => n.position)) - 1 : 0
}

/** The row for a new Post It, in front of `others`. Null when nothing was written. */
export function newPostIt(html: string, color: PostItColor, others: PostItRow[], userId: string, now = new Date()): PostItRow | null {
  const body = normalizeBody(html)
  if (!body) return null
  return { id: crypto.randomUUID(), user_id: userId, body, color, position: frontPosition(others), created_at: now.toISOString(), deleted_at: null }
}
