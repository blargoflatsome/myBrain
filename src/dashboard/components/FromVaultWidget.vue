<template>
  <section v-if="queue.length || undoable.ownLines('from-vault').length" :class="card" data-testid="dash-from-vault" aria-labelledby="dash-from-vault-heading">
    <h2 id="dash-from-vault-heading" class="text-lg font-semibold">{{ m.heading }}</h2>
    <UndoLine v-for="l in undoable.ownLines('from-vault')" :key="l.key" :line="l" tag="p" in-box class="!pl-0" @undo="(el) => undoable.run(l, el)" />
    <template v-if="day.done">
      <p class="text-muted" data-testid="from-vault-tomorrow">{{ m.tomorrow }}</p>
      <button v-if="next" type="button" :class="[smallButton, 'self-start']" @click="showAnother">{{ m.showAnother }}</button>
    </template>
    <template v-else-if="current">
      <p class="text-xs text-muted">{{ bucketName(current.bucket_id) }}</p>
      <RouterLink :to="linkTo({ kind: 'vault_item', id: current.id, bucket: current.bucket_id })" class="self-start text-lg font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]" data-testid="from-vault-title">
        {{ current.title }}
      </RouterLink>
      <p v-if="firstLine" class="line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">{{ firstLine }}</p>
      <p class="font-medium">{{ m.prompt }}</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" :class="primaryButton" data-testid="from-vault-keep" @click="keep(current)">{{ m.keep }}</button>
        <button type="button" :class="secondaryButton" data-testid="from-vault-delete" @click="remove(current)">{{ m.delete }}</button>
        <button v-if="next" type="button" :class="smallButton" data-testid="from-vault-another" @click="showAnother">{{ m.showAnother }}</button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, From the Vault: one old Vault item a day, never a list, with "Still want this?": Keep, Delete or
// Show another. Nothing to sort or label; the item that has waited longest comes back first.
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useRows } from '@/sync/useRows'
import { useVisibleBuckets } from '@/vault/useVisibleBuckets'
import { resurfaceQueue } from '@/vault/resurface'
import { useBrainStore } from '@/stores/brain'
import { zonedTime } from '@/time/days'
import { useToday } from '@/composables/useToday'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import UndoLine from '@/components/UndoLine.vue'
import { linkTo } from '@/router/links'
import { plainText } from '@/journal/body'
import { messages } from '@/messages'
import { card, primaryButton, secondaryButton, smallButton } from '@/ui/styles'
import { readJson, writeJson } from '@/ui/storage'
import type { VaultItemRow } from '@/sync/types'

const m = messages.dashboard.fromVault
const brain = useBrainStore()
const items = useRows('vault_items')
const buckets = useVisibleBuckets()
const { today, timeZone } = useToday()
// Worked out from the start of today, so the day's item stays put all day (and matches on my other devices).
const queue = computed(() => resurfaceQueue(items.value, buckets.value, new Date(zonedTime(today.value, '00:00', timeZone.value))))

// Show another and "done for today" are remembered on this device for the day, like Up next's Something else.
const KEY = 'my-brain:from-vault'
interface Day {
  date: string
  skipped: string[]
  done: boolean
}
const fresh = (date: string): Day => ({ date, skipped: [], done: false })
const day = ref<Day>(fresh(today.value))
watch(
  today,
  (date) => {
    const saved = readJson<Day>(KEY)
    day.value = saved?.date === date && Array.isArray(saved.skipped) ? saved : fresh(date)
  },
  { immediate: true },
)
function save(next: Day) {
  day.value = next
  writeJson(KEY, next)
}
const waiting = computed(() => queue.value.filter((i) => !day.value.skipped.includes(i.id)))
const current = computed(() => waiting.value[0] ?? null)
const next = computed(() => (day.value.done ? waiting.value[0] : waiting.value[1]) ?? null)
const firstLine = computed(() => plainText(current.value?.notes ?? '').split('\n').find((l) => l.trim()) ?? '')
const bucketName = (id: string) => buckets.value.find((b) => b.id === id)?.name ?? ''

function showAnother() {
  if (day.value.done) save({ ...day.value, done: false })
  else if (current.value) save({ ...day.value, skipped: [...day.value.skipped, current.value.id] })
}
async function keep(item: VaultItemRow) {
  await brain.keepVaultItem(item.id)
  save({ ...day.value, done: true })
}
const undoable = useUndoInPlace()
async function remove(item: VaultItemRow) {
  const putBack = await brain.deleteVaultItem(item.id)
  save({ ...day.value, done: true })
  undoable.offer(messages.undo.deleted(item.title), async () => {
    await putBack()
    save({ ...day.value, done: false })
  }, { list: 'from-vault' })
}
</script>
