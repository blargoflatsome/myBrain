// SPEC §2 Tags on every list: Show only (any of the chosen tags) and Group by tag work the same on every list that
// carries tags. Pure rules; `useTagList` wires them to a page.
import type { ItemTagRow, TaggedType, TagRow } from '@/sync/types'

/** The Show only choice for things with no tag. */
export const NO_TAG = 'none'

export interface TagView {
  /** Chosen tag ids (and NO_TAG); empty shows everything. */
  only: string[]
  grouped: boolean
}

export const emptyTagView = (): TagView => ({ only: [], grouped: false })

/** One section of a list: a tag's (`tag` null is No tag), or the whole list ungrouped (`tag` undefined). */
export interface TagSection<T> {
  key: string
  tag?: TagRow | null
  items: T[]
}

const byName = (a: TagRow, b: TagRow) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/** Each item's live tags of one type, A to Z, by item id. */
export function tagsByItem(itemTags: readonly ItemTagRow[], tags: readonly TagRow[], type: TaggedType): Map<string, TagRow[]> {
  const live = new Map(tags.filter((t) => !t.deleted_at).map((t) => [t.id, t]))
  const out = new Map<string, TagRow[]>()
  for (const link of itemTags) {
    const tag = live.get(link.tag_id)
    if (link.deleted_at || link.item_type !== type || !tag) continue
    const mine = out.get(link.item_id) ?? []
    if (!mine.includes(tag)) out.set(link.item_id, [...mine, tag].sort(byName))
  }
  return out
}

/** The tags these items carry, A to Z, and whether any item has none. */
export function tagChoices(ids: readonly string[], byItem: Map<string, TagRow[]>): { tags: TagRow[]; noTag: boolean } {
  const tags = new Map<string, TagRow>()
  let noTag = false
  for (const id of ids) {
    const mine = byItem.get(id) ?? []
    if (!mine.length) noTag = true
    for (const t of mine) tags.set(t.id, t)
  }
  return { tags: [...tags.values()].sort(byName), noTag }
}

/** The view with choices that match nothing in the list left out, so a stale choice never hides everything. */
export function liveView(view: TagView, choices: { tags: TagRow[]; noTag: boolean }): TagView {
  const only = view.only.filter((id) => (id === NO_TAG ? choices.noTag : choices.tags.some((t) => t.id === id)))
  return { only, grouped: view.grouped }
}

/** How many choices are on (each tag, No tag, and grouping). */
export const tagViewCount = (view: TagView) => view.only.length + Number(view.grouped)

function wanted(only: readonly string[], tags: readonly TagRow[]): boolean {
  if (!only.length) return true
  return tags.length ? tags.some((t) => only.includes(t.id)) : only.includes(NO_TAG)
}

/** The items with any chosen tag (or no tag, when No tag is chosen), in their order; all of them when none is chosen. */
export function showOnly<T>(items: readonly T[], idOf: (item: T) => string, byItem: Map<string, TagRow[]>, only: readonly string[]): T[] {
  return items.filter((i) => wanted(only, byItem.get(idOf(i)) ?? []))
}

/**
 * The items in sections by tag, A to Z, with No tag last; an item with two tags is in both, and each section keeps the
 * list's order. With Show only on, only the chosen tags' sections.
 */
export function tagSections<T>(items: readonly T[], idOf: (item: T) => string, byItem: Map<string, TagRow[]>, only: readonly string[]): TagSection<T>[] {
  const sections = new Map<string, TagSection<T>>()
  for (const item of items) {
    const mine = byItem.get(idOf(item)) ?? []
    for (const tag of mine.length ? mine : [null]) {
      const key = tag ? tag.id : NO_TAG
      if (only.length && !only.includes(key)) continue
      if (!sections.has(key)) sections.set(key, { key, tag, items: [] })
      sections.get(key)!.items.push(item)
    }
  }
  return [...sections.values()].sort((a, b) => (!a.tag ? 1 : !b.tag ? -1 : byName(a.tag, b.tag)))
}
