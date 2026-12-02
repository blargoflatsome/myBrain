<template>
  <main class="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 pt-8 md:px-8 pb-28">
    <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
    <!-- SPEC §2 Undo in place: a deleted orphan's card is replaced by the next one, so its Undo shows above it. -->
    <UndoLine v-for="l in undoable.ownLines()" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />

    <!-- SPEC §5 Orphans, Tidy up the Vault: old Vault items one at a time, on the same card. -->
    <template v-if="tidying">
      <section v-if="tidyCurrent" :key="tidyCurrent.id" class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4" :aria-label="t.cardLabel" data-testid="tidy-card">
        <p class="text-sm text-muted" role="status" data-testid="tidy-position">{{ m.position(tidyIndex + 1, tidyIds.length) }} · {{ bucketName(tidyCurrent.bucket_id) }}</p>
        <p class="text-lg font-medium break-words" data-testid="tidy-title">{{ tidyCurrent.title }}</p>
        <p v-if="tidyCurrent.notes" class="line-clamp-3 text-sm text-muted [overflow-wrap:anywhere]">{{ plainText(tidyCurrent.notes) }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" :class="primaryButton" data-testid="tidy-keep" @click="tidyKeep(tidyCurrent)">{{ t.keep }}</button>
          <button type="button" :class="secondaryButton" data-testid="tidy-toss" @click="tidyToss(tidyCurrent)">{{ t.toss }}</button>
          <button type="button" :class="smallButton" data-testid="tidy-edit" @click="editing = tidyCurrent">{{ t.edit }}</button>
        </div>
      </section>
      <p v-else class="text-lg font-medium" role="status" data-testid="tidy-done">{{ t.done }}</p>
      <button type="button" :class="[smallButton, 'self-start']" @click="tidying = false">{{ t.back }}</button>
      <VaultItemEditor :item="editing" :buckets="buckets" @save="tidySave" @delete="tidyToss" @close="editing = null" />
    </template>
    <template v-else>
      <!-- SPEC §5 Celebrations: sorting the last orphan gets a friendly "all sorted". -->
      <div v-if="!current && sortedAll" class="flex items-center gap-4 rounded-2xl bg-surface p-6" role="status" data-testid="orphans-sorted">
        <span class="celebrate-fold flex size-12 shrink-0 items-center justify-center rounded-full bg-done text-bg" aria-hidden="true"><AppIcon name="check" size="size-7" /></span>
        <span class="text-lg font-medium">{{ messages.celebrations.orphansSorted }}</span>
      </div>
      <p v-else-if="!current" class="text-muted">{{ m.empty }}</p>

      <!-- SPEC §5 Orphans: one at a time, oldest first, like the routine run screen. -->
      <section v-else :key="current.id" class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4" :aria-label="m.cardLabel" tabindex="-1" data-testid="orphan-card">
        <div class="flex items-center justify-between gap-3">
          <p class="text-sm text-muted" role="status" data-testid="orphan-position">{{ m.position(index + 1, queue.length) }}</p>
          <RowDelete :label="m.deleteLabel" @click="remove(current)" />
        </div>
        <p class="text-sm text-muted">{{ m.itemPrompt }}</p>
        <p class="text-lg break-words whitespace-pre-wrap" data-testid="orphan-body">{{ current.body }}</p>
        <DestinationPicker :allow-later="false" @choose="(c) => file(current!, c)" />
        <button v-if="queue.length > 1" type="button" :class="[smallButton, 'self-start']" data-testid="orphan-skip" @click="skip">
          {{ m.skip }}
        </button>
      </section>
      <!-- Its count shows only here, never in the menu or Up next, so it never nags. -->
      <button v-if="stale.length" type="button" :class="[smallButton, 'self-start']" data-testid="tidy-start" @click="startTidy">
        <AppIcon name="vault" />{{ t.start(stale.length) }}
      </button>
    </template>
  </main>
</template>

<script setup lang="ts">
// SPEC §5 Orphans: things saved with "Decide later" wait here, shown one at a time until I file, delete or skip them.
import { useRows } from '@/sync/useRows'
import { computed, nextTick, ref } from 'vue'
import { untilShown } from '@/a11y/focus'
import AppIcon from '@/components/AppIcon.vue'
import RowDelete from '@/components/RowDelete.vue'
import DestinationPicker from '@/capture/components/DestinationPicker.vue'
import { useBrainStore } from '@/stores/brain'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { messages } from '@/messages'
import type { CaptureInput } from '@/capture/capture'
import type { InboxRow } from '@/sync/types'
import { oldestFirst } from '@/capture/capture'
import { primaryButton, secondaryButton, smallButton } from '@/ui/styles'
import VaultItemEditor from '@/vault/components/VaultItemEditor.vue'
import { useVisibleBuckets } from '@/vault/useVisibleBuckets'
import { staleItems } from '@/vault/resurface'
import { plainText } from '@/journal/body'
import { useNow } from '@/composables/useNow'
import type { VaultItemRow } from '@/sync/types'

const brain = useBrainStore()
const undoable = useUndoInPlace()
const m = messages.inbox

const orphans = useRows('inbox')
const queue = computed(() => oldestFirst(orphans.value))

// Skip moves on to the next one; past the newest it comes round to the oldest again, so a skipped orphan waits at
// the back of the line. Only while I'm on this page: the next visit starts from the oldest.
const cursor = ref(0)
const index = computed(() => (queue.value.length ? cursor.value % queue.value.length : 0))
const current = computed<InboxRow | undefined>(() => queue.value[index.value])
function skip() {
  cursor.value = index.value + 1
}

const sortedAll = ref(false)
async function file(item: InboxRow, choice: Omit<CaptureInput, 'text'>) {
  const last = queue.value.length === 1
  await brain.fileOrphan(item.id, choice)
  if (last) sortedAll.value = true
}

async function remove(item: InboxRow) {
  const last = queue.value.length === 1
  const putBack = await brain.removeOrphan(item.id)
  if (last) sortedAll.value = true
  undoable.offer(messages.undo.deleted(preview(item.body)), putBack, { focusAfter: () => cardShown(item.id) })
}

/** Where keyboard focus lands after Undo: the card now shown. */
async function cardShown(broughtBack: string) {
  // After Undo, the orphan comes back through the device database a moment later.
  await untilShown(() => queue.value.some((o) => o.id === broughtBack))
  await nextTick()
  return document.querySelector<HTMLElement>('[data-testid="orphan-card"]')
}

// ---------- Tidy up the Vault (SPEC §5 Orphans) ----------
const t = messages.inbox.tidy
const vaultItems = useRows('vault_items')
const buckets = useVisibleBuckets()
const now = useNow()
const stale = computed(() => staleItems(vaultItems.value, buckets.value, now.value))
const bucketName = (id: string) => buckets.value.find((b) => b.id === id)?.name ?? ''
// The items to go through are fixed when I start, so the count reads "1 of 6" however they leave the line.
const tidying = ref(false)
const tidyIds = ref<string[]>([])
const handled = ref<string[]>([])
const editing = ref<VaultItemRow | null>(null)
function startTidy() {
  tidyIds.value = stale.value.map((i) => i.id)
  handled.value = []
  tidying.value = true
}
const tidyIndex = computed(() => tidyIds.value.findIndex((id) => !handled.value.includes(id) && vaultItems.value.some((i) => i.id === id)))
const tidyCurrent = computed(() => (tidyIndex.value >= 0 ? (vaultItems.value.find((i) => i.id === tidyIds.value[tidyIndex.value]) ?? null) : null))
const done = (id: string) => (handled.value = [...handled.value, id])
async function tidyKeep(item: VaultItemRow) {
  await brain.keepVaultItem(item.id)
  done(item.id)
}
async function tidyToss(item: VaultItemRow) {
  editing.value = null
  const putBack = await brain.deleteVaultItem(item.id)
  done(item.id)
  undoable.offer(messages.undo.deleted(item.title), async () => {
    await putBack()
    handled.value = handled.value.filter((id) => id !== item.id)
  })
}
async function tidySave(item: VaultItemRow) {
  await brain.saveVaultItem(item)
  editing.value = null
  done(item.id)
}

/** The start of an orphan's text, for its Undo line. */
function preview(body: string) {
  const line = body.trim().split(/\r?\n/)[0] ?? ''
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line
}
</script>
