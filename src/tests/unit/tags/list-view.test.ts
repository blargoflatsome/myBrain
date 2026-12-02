import { describe, expect, it } from 'vitest'
import { liveView, NO_TAG, showOnly, tagChoices, tagsByItem, tagSections } from '@/tags/listView'
import type { ItemTagRow, TagRow } from '@/sync/types'

const tag = (id: string, name: string, deleted_at: string | null = null): TagRow => ({ id, name, deleted_at })
const link = (itemId: string, tagId: string, item_type: ItemTagRow['item_type'] = 'task', deleted_at: string | null = null): ItemTagRow =>
  ({ id: `${itemId}-${tagId}`, item_type, item_id: itemId, tag_id: tagId, deleted_at })

describe('SPEC §2 Tags on every list', () => {
  const tags = [tag('w', 'weekend'), tag('h', 'House'), tag('x', 'gone', '2026-11-01')]
  const links = [link('roof', 'h'), link('roof', 'w'), link('milk', 'h'), link('read', 'x'), link('paint', 'h', 'task', '2026-11-01'), link('roof', 'w', 'habit')]
  const byItem = tagsByItem(links, tags, 'task')
  const items = ['roof', 'milk', 'read', 'paint']
  const id = (s: string) => s

  it('the choices are the live tags in the list, A to Z, and No tag when something has none', () => {
    expect(tagChoices(items, byItem)).toEqual({ tags: [tags[1], tags[0]], noTag: true })
    expect(tagChoices(['roof'], byItem).noTag).toBe(false)
  })

  it('Show only lists what has any chosen tag, or no tag for No tag, in the list’s order; nothing chosen shows all', () => {
    expect(showOnly(items, id, byItem, ['w', 'h'])).toEqual(['roof', 'milk'])
    expect(showOnly(items, id, byItem, ['w'])).toEqual(['roof']) // its other tag isn't chosen
    expect(showOnly(items, id, byItem, [NO_TAG])).toEqual(['read', 'paint'])
    expect(showOnly(items, id, byItem, [])).toEqual(items)
  })

  it('grouped: sections by tag A to Z, No tag last, an item with two tags in both; Show only keeps just its sections', () => {
    const sections = (only: string[]) => tagSections(items, id, byItem, only).map((s) => [s.tag?.name ?? null, s.items])
    expect(sections([])).toEqual([['House', ['roof', 'milk']], ['weekend', ['roof']], [null, ['read', 'paint']]])
    expect(sections(['w'])).toEqual([['weekend', ['roof']]])
  })

  it('a chosen tag no longer in the list (another day, a deleted tag) is ignored instead of hiding everything', () => {
    expect(liveView({ only: ['w', 'x', NO_TAG], grouped: true }, tagChoices(['roof', 'milk'], byItem))).toEqual({ only: ['w'], grouped: true })
  })
})
