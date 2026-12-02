<template>
  <dialog
    ref="dialog"
    :aria-label="m.windowLabel"
    class="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/50 md:mx-auto md:mt-[8dvh] md:h-auto md:max-h-[80dvh] md:max-w-xl md:rounded-2xl md:border md:border-line"
    data-testid="search-dialog"
    @close="onClosed"
  >
    <div class="flex h-full flex-col">
      <div class="flex items-center gap-2 border-b border-line p-3 pr-14">
        <input
          ref="box"
          v-model="query"
          type="search"
          enterkeyhint="search"
          class="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-base text-ink"
          :aria-label="m.placeholder"
          :placeholder="m.placeholder"
        >
        <!-- SPEC §5 Global search and tags, Filters: optional, behind one button; its count says what's on. -->
        <button
          type="button"
          class="relative flex size-12 shrink-0 items-center justify-center rounded-xl border"
          :class="panelOpen || count ? selected : 'border-line text-ink'"
          :aria-expanded="panelOpen"
          aria-controls="search-filters"
          :aria-label="count ? m.filtersOn(count) : m.filters"
          :title="m.filters"
          data-testid="search-filters"
          @click="panelOpen = !panelOpen"
        >
          <AppIcon name="filter" size="size-5" />
          <span v-if="count" class="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-xs font-semibold text-bg" aria-hidden="true">{{ count }}</span>
        </button>
      </div>

      <div class="flex-1 overflow-y-auto px-3 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <!-- What's on stays in view, each with its own ✕ (SPEC §2 Folded away, never out of sight). -->
        <div v-if="count" class="mb-3 flex flex-wrap items-center gap-1.5" role="group" :aria-label="m.chosen" data-testid="search-chosen">
          <button v-for="c in chosenChips" :key="c.key" type="button" class="flex items-center gap-1" :class="filterChip(true)" :aria-label="m.removeFilter(c.label)" @click="c.remove()">
            {{ c.label }}<AppIcon name="close" />
          </button>
          <button type="button" class="min-h-9 px-2 text-sm text-muted underline underline-offset-4" @click="clearFilters">{{ m.clearFilters }}</button>
        </div>

        <!-- SPEC §5 Suggested filters as I type: always my choice; ignoring one keeps searching the words. -->
        <div v-if="suggestions.length" class="mb-3 flex flex-wrap gap-1.5" role="group" :aria-label="m.suggestions" data-testid="search-suggestions">
          <button v-for="sg in suggestions" :key="`${sg.kind}:${sg.id}`" type="button" class="flex items-center gap-1" :class="filterChip(false)" @click="applySuggestion(sg)">
            <AppIcon name="filter" />{{ suggestionLabel(sg) }}
          </button>
        </div>
        <div v-if="hashMatches.length" class="mb-3 flex flex-wrap gap-1.5" role="group" :aria-label="m.tagSuggestions" data-testid="search-tag-suggestions">
          <button v-for="t in hashMatches" :key="t.id" type="button" :class="filterChip(false)" @click="pickHashTag(t.id)">#{{ t.name }}</button>
        </div>

        <div v-if="panelOpen" id="search-filters" class="mb-4 flex flex-col gap-4 rounded-2xl border border-line p-3" data-testid="search-filter-panel">
          <ChoiceChips :label="m.show" :options="typeOptions" :model-value="filters.type" test-id="search-type" @update:model-value="setType" />
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class="flex items-center gap-1.5" :class="filterChip(filters.important)" :aria-pressed="filters.important" data-testid="search-important" @click="filters.important = !filters.important">
              <AppIcon name="star" />{{ m.important }}
            </button>
          </div>
          <fieldset v-if="tags.length" class="flex flex-col gap-2">
            <legend class="pb-2 text-sm text-muted">{{ m.tags }}</legend>
            <div class="flex flex-wrap gap-1.5">
              <button v-for="t in shownTags" :key="t.id" type="button" :class="filterChip(filters.tagIds.includes(t.id))" :aria-pressed="filters.tagIds.includes(t.id)" @click="toggleIn('tagIds', t.id)">
                #{{ t.name }}
              </button>
            </div>
          </fieldset>
          <button type="button" class="flex min-h-11 items-center gap-1 self-start text-sm font-medium text-accent" :aria-expanded="more" data-testid="search-more-filters" @click="more = !more">
            <AppIcon :name="more ? 'chevronUp' : 'chevronDown'" />{{ more ? m.fewerFilters : m.moreFilters }}
          </button>
          <template v-if="more">
            <fieldset v-if="filters.type === 'vault_item' && buckets.length" class="flex flex-col gap-2">
              <legend class="pb-2 text-sm text-muted">{{ m.buckets }}</legend>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="b in buckets" :key="b.id" type="button" :class="filterChip(filters.bucketIds.includes(b.id))" :aria-pressed="filters.bucketIds.includes(b.id)" @click="toggleIn('bucketIds', b.id)">
                  {{ b.name }}
                </button>
              </div>
            </fieldset>
            <div class="flex flex-wrap gap-1.5">
              <template v-if="filters.type === 'all' || filters.type === 'task'">
                <button v-for="st in (['open', 'done'] as const)" :key="st" type="button" :class="filterChip(filters.taskState === st)" :aria-pressed="filters.taskState === st" @click="filters.taskState = filters.taskState === st ? null : st">
                  {{ st === 'open' ? m.taskOpen : m.taskDone }}
                </button>
              </template>
              <template v-if="filters.type === 'all' || filters.type === 'vault_item'">
                <button v-if="hasCheckable" type="button" :class="filterChip(filters.notChecked)" :aria-pressed="filters.notChecked" @click="filters.notChecked = !filters.notChecked">{{ m.notChecked }}</button>
                <button v-if="hasRated" type="button" :class="filterChip(filters.rated)" :aria-pressed="filters.rated" @click="filters.rated = !filters.rated">{{ m.rated }}</button>
              </template>
            </div>
            <fieldset v-if="tags.length > TOP_TAGS" class="flex flex-col gap-2">
              <legend class="pb-2 text-sm text-muted">{{ m.allTags(tags.length) }}</legend>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="t in tags" :key="t.id" type="button" :class="filterChip(filters.tagIds.includes(t.id))" :aria-pressed="filters.tagIds.includes(t.id)" @click="toggleIn('tagIds', t.id)">
                  #{{ t.name }}
                </button>
              </div>
            </fieldset>
          </template>
          <button type="button" :class="[smallButton, 'self-end']" @click="panelOpen = false">{{ m.closeFilters }}</button>
        </div>

        <template v-if="!searching">
          <!-- SPEC §5 Before I type: what I opened lately and what I made lately. -->
          <section v-if="recentOpened.length" class="mb-4 flex flex-col gap-1" data-testid="search-recent-opened">
            <div class="flex items-center justify-between px-1">
              <h2 class="text-xs font-semibold text-muted">{{ m.recentlyOpened }}</h2>
              <button type="button" class="min-h-9 px-2 text-xs text-muted underline" :aria-label="m.clearRecentLabel" @click="clearRecent">{{ m.clearRecent }}</button>
            </div>
            <SearchResultRow v-for="r in recentOpened" :key="r.id" :doc="r" query="" @open="openResult(r)" />
          </section>
          <section v-if="recentAdded.length" class="mb-4 flex flex-col gap-1" data-testid="search-recent-added">
            <h2 class="px-1 text-xs font-semibold text-muted">{{ m.recentlyAdded }}</h2>
            <SearchResultRow v-for="r in recentAdded" :key="r.id" :doc="r" query="" @open="openResult(r)" />
          </section>
          <p v-if="!recentOpened.length && !recentAdded.length" class="text-sm text-muted">{{ m.hint }}</p>
        </template>
        <p v-else-if="!results.length" class="text-muted" role="status">{{ m.noResults }}</p>
        <!-- SPEC §5 Locking my journal: journal writing isn't searched until this device unlocks it. -->
        <p v-if="searching && journalLocked" class="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-muted" data-testid="search-journal-locked">
          {{ messages.journalLock.searchLocked }}
          <button type="button" class="min-h-11 underline underline-offset-4" @click="openJournal">{{ messages.journalLock.openJournal }}</button>
        </p>
        <template v-if="searching">
          <section v-for="g in groups" :key="g.type" class="mb-4 flex flex-col gap-1" :data-testid="`results-${g.type}`">
            <h2 class="px-1 text-xs font-semibold text-muted">{{ m.types[g.type] }}</h2>
            <SearchResultRow v-for="r in g.items" :key="r.id" :doc="r" :query="query" @open="openResult(r)" />
            <!-- SPEC §5 Short groups: under All each type shows its best few; this shows the rest. -->
            <button v-if="filters.type === 'all' && g.total > g.items.length" type="button" class="min-h-11 self-start px-3 text-sm font-medium text-accent" data-testid="search-show-all" @click="setType(g.type)">
              {{ m.showAll(g.total, m.types[g.type]) }}
            </button>
          </section>
          <PageControls v-if="filters.type !== 'all'" v-model:page="page" :page-count="pageCount" :label="m.types[filters.type]" />
        </template>
      </div>
    </div>
    <CloseX :label="m.close" @click="store.close()" />
  </dialog>
</template>

<script setup lang="ts">
import { linkTo } from '@/router/links'
// SPEC §5 Global search and tags: search everything on this device; narrow it with Filters (optional, behind one
// button), suggested filters and #tags typed in the box; before I type, what I opened and made lately.
import { readTables } from '@/sync/db'
import { useDeviceQuery, useRows } from '@/sync/useRows'
import CloseX from '@/components/CloseX.vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { useSearchStore } from '@/stores/search'
import {
  emptyFilters, filterCount, groupResults, recentlyAdded, search, searchDocs, suggestFilters, takeHashTags, typingTag, withoutWords,
  type FilterSuggestion, type SearchDoc, type SearchFilters, type SearchType,
} from '@/search/search'
import { fold } from '@/search/search'
import { messages } from '@/messages'
import { selected, smallButton } from '@/ui/styles'
import { useJournalLock } from '@/journal/useJournalLock'
import { usePagination } from '@/composables/usePagination'
import AppIcon from '@/components/AppIcon.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import PageControls from '@/components/PageControls.vue'
import SearchResultRow from '@/search/components/SearchResultRow.vue'
import { activeBuckets } from '@/vault/rules'
import { readJson, writeJson } from '@/ui/storage'

const store = useSearchStore()
const route = useRoute()
const router = useRouter()
const m = messages.search
const { locked: journalLocked } = useJournalLock()
async function openJournal() {
  store.close()
  await router.push('/journal')
}

const dialog = ref<HTMLDialogElement | null>(null)
const box = ref<HTMLInputElement | null>(null)
const query = ref('')
const filters = reactive<SearchFilters>(emptyFilters())
const panelOpen = ref(false)
const more = ref(false)
const filterChip = (on: boolean) => ['min-h-9 shrink-0 rounded-full border px-3 text-sm', on ? selected : 'border-line text-ink']

// Built only while the window is open: building it reads every searchable row, so keeping it up to date in the
// background would redo that work after every save anywhere in the app.
const docs = useDeviceQuery<SearchDoc[]>(
  async (db, me) =>
    store.isOpen
      ? searchDocs({
          me,
          ...(await readTables(db, {
            tasks: 'tasks',
            vaultItems: 'vault_items',
            buckets: 'vault_buckets',
            journal: 'journal_entries',
            quests: 'quests',
            events: 'events',
            invites: 'event_invites',
            habits: 'habits',
            routines: 'routines',
            itemTags: 'item_tags',
          })),
        })
      : [],
  [],
  [() => store.isOpen],
)
const allTags = useRows((db) => (store.isOpen ? db.tags.toArray() : Promise.resolve([])), [() => store.isOpen])
const tags = computed(() => [...allTags.value].sort((a, b) => a.name.localeCompare(b.name)))
const rawBuckets = useRows((db) => (store.isOpen ? db.vault_buckets.toArray() : Promise.resolve([])), [() => store.isOpen])
const buckets = computed(() => activeBuckets(rawBuckets.value))

// The Filters panel shows my 8 most used tags; the rest are under More filters.
const TOP_TAGS = 8
const shownTags = computed(() => {
  const uses = new Map<string, number>()
  for (const d of docs.value) for (const t of d.tagIds) uses.set(t, (uses.get(t) ?? 0) + 1)
  return [...tags.value].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name)).slice(0, TOP_TAGS)
})
const hasCheckable = computed(() => docs.value.some((d) => d.type === 'vault_item' && d.checkable))
const hasRated = computed(() => docs.value.some((d) => d.type === 'vault_item' && d.rating))
const typesIHave = computed(() => new Set(docs.value.map((d) => d.type)))
const typeOptions = computed(() => [
  { value: 'all' as const, label: m.all },
  ...(Object.keys(m.types) as SearchType[]).filter((t) => typesIHave.value.has(t)).map((t) => ({ value: t, label: m.types[t] })),
])

const count = computed(() => filterCount(filters))
const hashMatches = computed(() => {
  const typed = typingTag(query.value)
  if (typed === null) return []
  return tags.value.filter((t) => !filters.tagIds.includes(t.id) && fold(t.name).startsWith(fold(typed))).slice(0, 6)
})
// A #tag still being typed is a tag being picked, not words to find (SPEC §5 #tags in the box).
const words = computed(() => (hashMatches.value.length ? query.value.replace(/#[^\s#]*$/, '') : query.value))
const results = computed(() => search(docs.value, words.value, filters))
// One type lists every match a page at a time (SPEC §2 Long lists come in pages); under All, short groups.
const { page, pageCount, pageItems } = usePagination(results, 20)
watch([query, () => ({ ...filters })], () => (page.value = 1), { deep: true })
const groups = computed(() => groupResults(filters.type === 'all' ? results.value : pageItems.value, filters.type))
const searching = computed(() => !!words.value.trim() || count.value > 0)

function setType(t: SearchFilters['type']) {
  filters.type = t
  // Buckets belong to The Vault; they come off when another type is shown.
  if (t !== 'vault_item') filters.bucketIds = []
}
function toggleIn(key: 'tagIds' | 'bucketIds', id: string) {
  filters[key] = filters[key].includes(id) ? filters[key].filter((x) => x !== id) : [...filters[key], id]
}
function clearFilters() {
  Object.assign(filters, emptyFilters())
}
const nameOfTag = (id: string) => `#${tags.value.find((t) => t.id === id)?.name ?? ''}`
const nameOfBucket = (id: string) => buckets.value.find((b) => b.id === id)?.name ?? ''
const chosenChips = computed(() => [
  ...(filters.type !== 'all' ? [{ key: 'type', label: m.types[filters.type], remove: () => setType('all') }] : []),
  ...(filters.important ? [{ key: 'important', label: m.important, remove: () => (filters.important = false) }] : []),
  ...filters.bucketIds.map((id) => ({ key: `b:${id}`, label: nameOfBucket(id), remove: () => toggleIn('bucketIds', id) })),
  ...(filters.taskState ? [{ key: 'state', label: filters.taskState === 'open' ? m.taskOpen : m.taskDone, remove: () => (filters.taskState = null) }] : []),
  ...(filters.notChecked ? [{ key: 'checked', label: m.notChecked, remove: () => (filters.notChecked = false) }] : []),
  ...(filters.rated ? [{ key: 'rated', label: m.rated, remove: () => (filters.rated = false) }] : []),
  ...filters.tagIds.map((id) => ({ key: `t:${id}`, label: nameOfTag(id), remove: () => toggleIn('tagIds', id) })),
])

// ---------- Suggested filters and #tags in the box ----------
const suggestions = computed(() => suggestFilters(query.value, { tags: tags.value, buckets: buckets.value, typeNames: m.types }, filters))
function suggestionLabel(sg: FilterSuggestion) {
  return sg.kind === 'tag' ? m.suggestTag(sg.name) : sg.kind === 'bucket' ? m.suggestBucket(sg.name) : m.suggestType(sg.name)
}
function applySuggestion(sg: FilterSuggestion) {
  query.value = withoutWords(query.value, sg.words)
  if (sg.kind === 'tag') toggleIn('tagIds', sg.id)
  else if (sg.kind === 'bucket') {
    setType('vault_item')
    toggleIn('bucketIds', sg.id)
  } else setType(sg.id)
  box.value?.focus()
}
function pickHashTag(id: string) {
  query.value = query.value.replace(/#[^\s#]*$/, '').trimEnd()
  toggleIn('tagIds', id)
  box.value?.focus()
}
// A whole tag name and a space turns into that tag's filter (SPEC §5 #tags in the box).
watch(query, (q) => {
  const taken = takeHashTags(q, tags.value)
  if (!taken.tagIds.length) return
  query.value = taken.query
  for (const id of taken.tagIds) if (!filters.tagIds.includes(id)) filters.tagIds = [...filters.tagIds, id]
})

// ---------- Before I type ----------
const RECENT_KEY = 'my-brain:search-recent'
const recentKeys = ref<string[]>([])
const keyOf = (d: SearchDoc) => `${d.type}:${d.id}`
const recentOpened = computed(() => {
  const byKey = new Map(docs.value.map((d) => [keyOf(d), d]))
  return recentKeys.value.map((k) => byKey.get(k)).filter((d): d is SearchDoc => !!d)
})
const recentAdded = computed(() => recentlyAdded(docs.value))
function remember(d: SearchDoc) {
  recentKeys.value = [keyOf(d), ...recentKeys.value.filter((k) => k !== keyOf(d))].slice(0, 5)
  writeJson(RECENT_KEY, recentKeys.value)
}
function clearRecent() {
  recentKeys.value = []
  writeJson(RECENT_KEY, null)
}

watch(
  () => store.isOpen,
  async (open) => {
    await nextTick()
    if (open && !dialog.value?.open) {
      recentKeys.value = readJson<string[]>(RECENT_KEY) ?? []
      if (store.startFilters) {
        query.value = ''
        Object.assign(filters, emptyFilters(), store.startFilters)
        store.startFilters = null
      }
      dialog.value?.showModal()
      box.value?.focus()
      box.value?.select()
    }
    if (!open && dialog.value?.open) dialog.value.close()
  },
)
// Filters reset when Search closes (SPEC §5 Global search and tags, Filters).
function onClosed() {
  store.close()
  clearFilters()
  panelOpen.value = false
  more.value = false
}
watch(() => route.fullPath, () => store.close())

const targets: Record<SearchType, (d: SearchDoc) => RouteLocationRaw> = {
  task: (d) => linkTo({ kind: 'task', id: d.id }),
  habit: (d) => linkTo({ kind: 'habit', id: d.id }),
  routine: (d) => linkTo({ kind: 'routine', id: d.id }),
  event: (d) => linkTo({ kind: 'event', id: d.id, date: d.date }),
  journal_entry: (d) => linkTo({ kind: 'journal', date: d.date ?? '' }),
  vault_item: (d) => linkTo({ kind: 'vault_item', id: d.id, bucket: d.bucketId }),
  quest: (d) => linkTo({ kind: 'quest', id: d.id }),
}
async function openResult(doc: SearchDoc) {
  remember(doc)
  store.close()
  await router.push(targets[doc.type](doc))
}
</script>
