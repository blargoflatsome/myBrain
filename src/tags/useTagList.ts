import { computed, ref, type Ref } from 'vue'
import { useRows } from '@/sync/useRows'
import { readJson, writeJson } from '@/ui/storage'
import { emptyTagView, liveView, showOnly, tagChoices, tagsByItem, tagSections, type TagSection, type TagView } from '@/tags/listView'
import type { TaggedType } from '@/sync/types'

/**
 * A page's Tags button (SPEC §2 Tags on every list): the tags on its list, what's chosen (remembered per page on this
 * device), the items it shows and their sections. `groupable` leaves some items out of grouping (crossed-off tasks
 * stay at the end): they come back as `rest`.
 */
export function useTagList<T>(page: string, type: TaggedType, items: Ref<readonly T[]>, idOf: (item: T) => string, groupable: (item: T) => boolean = () => true) {
  const itemTags = useRows('item_tags')
  const tags = useRows('tags')
  const byItem = computed(() => tagsByItem(itemTags.value, tags.value, type))
  const choices = computed(() => tagChoices(items.value.map(idOf), byItem.value))
  const available = computed(() => choices.value.tags.length > 0)

  const viewKey = `my-brain:tag-view:${page}`
  const foldedKey = `my-brain:tag-folded:${page}`
  const savedView = readJson<TagView>(viewKey)
  const saved = ref<TagView>(Array.isArray(savedView?.only) ? { only: savedView.only, grouped: !!savedView.grouped } : emptyTagView())
  const view = computed(() => (available.value ? liveView(saved.value, choices.value) : emptyTagView()))
  function setView(next: TagView) {
    saved.value = next
    writeJson(viewKey, next.only.length || next.grouped ? next : null)
  }

  const shown = computed(() => showOnly(items.value, idOf, byItem.value, view.value.only))
  const sections = computed<TagSection<T>[]>(() =>
    view.value.grouped ? tagSections(shown.value.filter(groupable), idOf, byItem.value, view.value.only) : [{ key: 'all', items: shown.value }],
  )
  const rest = computed(() => (view.value.grouped ? shown.value.filter((i) => !groupable(i)) : []))

  const folded = ref<string[]>(readJson<string[]>(foldedKey) ?? [])
  function toggleFold(key: string) {
    folded.value = folded.value.includes(key) ? folded.value.filter((k) => k !== key) : [...folded.value, key]
    writeJson(foldedKey, folded.value)
  }
  /** The section an item is shown in (its first), for Undo in place. */
  const sectionOf = (id: string) => sections.value.find((s) => s.items.some((i) => idOf(i) === id))

  return { choices, view, setView, shown, sections, rest, folded, toggleFold, sectionOf }
}
