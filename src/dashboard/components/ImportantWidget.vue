<template>
  <section :class="card" data-testid="dash-important" aria-labelledby="dash-important-heading">
    <div class="flex items-center justify-between gap-3">
      <h2 id="dash-important-heading" class="text-lg font-semibold">{{ m.heading }}</h2>
      <!-- SPEC §2 Folded away, never out of sight: the funnel is tinted while a type is chosen. -->
      <AppButton
        v-if="all.length && typeOptions.length > 2"
        kind="bare"
        type="button"
        class="flex size-11 shrink-0 items-center justify-center rounded-xl border"
        :class="filterOpen || shownType !== 'all' ? selected : 'border-line text-ink'"
        :aria-expanded="filterOpen"
        :aria-controls="filterOpen ? 'dash-important-filter' : undefined"
        :aria-label="shownType === 'all' ? m.filter : m.filterOn(messages.search.types[shownType])"
        :title="m.filter"
        data-testid="dash-important-filter"
        @click="filterOpen = !filterOpen"
      >
        <AppIcon name="filter" size="size-5" />
      </AppButton>
    </div>
    <p v-if="!all.length" class="text-muted">{{ m.empty }}</p>
    <template v-else>
      <div v-if="filterOpen && typeOptions.length > 2" id="dash-important-filter">
        <ChoiceChips :label="m.show" :options="typeOptions" :model-value="shownType" test-id="dash-important-type" @update:model-value="choose" />
      </div>
      <div v-for="g in groups" :key="g.type" class="flex flex-col gap-2">
        <h3 class="px-1 text-xs font-semibold text-muted">{{ messages.search.types[g.type] }}</h3>
        <SearchResultRow v-for="r in g.items" :key="r.id" :doc="r" query="" :star="false" class="border border-line hover:border-accent" @open="open(r)" />
      </div>
      <AppButton v-if="shownCount < total" kind="accentLink" data-testid="dash-important-all" @click="seeAll">
        {{ m.seeAll(total) }}
      </AppButton>
    </template>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, Important widget: what I've marked as mattering, in one place (open High tasks, priority habits,
// starred Vault items, Important journal days), Search's rows, with See all opening Search already filtered.
import AppButton from '@/components/AppButton.vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDeviceQuery } from '@/sync/useRows'
import { readTables } from '@/sync/db'
import { emptyFilters, groupResults, search, searchDocs, type SearchDoc, type SearchType } from '@/search/search'
import { searchTarget } from '@/search/targets'
import { useSearchStore } from '@/stores/search'
import SearchResultRow from '@/search/components/SearchResultRow.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import AppIcon from '@/components/AppIcon.vue'
import { messages } from '@/messages'
import { card, selected } from '@/ui/styles'
import { readKey, writeKey } from '@/ui/storage'

const m = messages.dashboard.important
const router = useRouter()
const searchWindow = useSearchStore()

const docs = useDeviceQuery<SearchDoc[]>(
  async (db, me) => {
    const t = await readTables(db, { tasks: 'tasks', vaultItems: 'vault_items', buckets: 'vault_buckets', journal: 'journal_entries', habits: 'habits' })
    return searchDocs({ ...t, me, quests: [], events: [], invites: [], routines: [], itemTags: [] })
  },
  [],
)
const all = computed(() => search(docs.value, '', { ...emptyFilters(), important: true }))

// Under All each type shows a few; one type shows more. The choice is remembered on this device.
const UNDER_ALL = 3
const ONE_TYPE = 8
const KEY = 'my-brain:dash-important-type'
const saved = readKey(KEY)
// The type chips stay folded behind the funnel until asked for.
const filterOpen = ref(false)
const type = ref<SearchType | 'all'>(saved === 'task' || saved === 'habit' || saved === 'vault_item' || saved === 'journal_entry' ? saved : 'all')
function choose(t: SearchType | 'all') {
  type.value = t
  writeKey(KEY, t === 'all' ? null : t)
}
const typeOptions = computed(() => [
  { value: 'all' as const, label: messages.search.all },
  ...(['task', 'habit', 'vault_item', 'journal_entry'] as const).filter((t) => all.value.some((d) => d.type === t)).map((t) => ({ value: t, label: messages.search.types[t] })),
])
// A type chosen earlier that has nothing now shows everything instead.
const shownType = computed(() => (typeOptions.value.some((o) => o.value === type.value) ? type.value : 'all'))
const inType = computed(() => (shownType.value === 'all' ? all.value : all.value.filter((d) => d.type === shownType.value)))
const groups = computed(() =>
  shownType.value === 'all' ? groupResults(inType.value, 'all', UNDER_ALL) : [{ type: shownType.value, items: inType.value.slice(0, ONE_TYPE), total: inType.value.length }],
)
const shownCount = computed(() => groups.value.reduce((n, g) => n + g.items.length, 0))
const total = computed(() => inType.value.length)

async function open(doc: SearchDoc) {
  await router.push(searchTarget(doc))
}
function seeAll() {
  searchWindow.open({ important: true, type: shownType.value })
}
</script>
