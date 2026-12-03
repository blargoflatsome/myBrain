<template>
  <section v-if="queue.length || undoable.ownLines('from-vault').length" :class="card" data-testid="dash-from-vault" aria-labelledby="dash-from-vault-heading">
    <h2 id="dash-from-vault-heading" class="text-lg font-semibold">{{ m.heading }}</h2>
    <UndoLine v-for="l in undoable.ownLines('from-vault')" :key="l.key" :line="l" tag="p" in-box class="!pl-0" @undo="(el) => undoable.run(l, el)" />
    <template v-if="current">
      <p class="text-xs text-muted">{{ bucketName(current.bucket_id) }}</p>
      <RouterLink :to="linkTo({ kind: 'vault_item', id: current.id, bucket: current.bucket_id })" class="self-start text-lg font-medium underline-offset-4 hover:underline [overflow-wrap:anywhere]" data-testid="from-vault-title">
        {{ current.title }}
      </RouterLink>
      <p v-if="firstLine" class="line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">{{ firstLine }}</p>
      <div :class="cardActions">
        <button type="button" :class="primaryButtonSmall" data-testid="from-vault-keep" @click="keep(current)">{{ m.keep }}</button>
        <button type="button" :class="smallButton" data-testid="from-vault-delete" @click="remove(current)">{{ m.delete }}</button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, From the Vault: old Vault items one at a time, never a list: Keep or Delete, and the next one
// shows. Nothing to sort or label; the item that has waited longest comes back first.
import { computed } from 'vue'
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
import { card, cardActions, primaryButtonSmall, smallButton } from '@/ui/styles'
import type { VaultItemRow } from '@/sync/types'

const m = messages.dashboard.fromVault
const brain = useBrainStore()
const items = useRows('vault_items')
const buckets = useVisibleBuckets()
const { today, timeZone } = useToday()
// Worked out from the start of today, so the same item leads on all my devices. A kept item leaves the queue (kept
// in the last 60 days) and a deleted one is gone, so the next one shows by itself.
const queue = computed(() => resurfaceQueue(items.value, buckets.value, new Date(zonedTime(today.value, '00:00', timeZone.value))))
const current = computed(() => queue.value[0] ?? null)
const firstLine = computed(() => plainText(current.value?.notes ?? '').split('\n').find((l) => l.trim()) ?? '')
const bucketName = (id: string) => buckets.value.find((b) => b.id === id)?.name ?? ''

async function keep(item: VaultItemRow) {
  await brain.keepVaultItem(item.id)
}
const undoable = useUndoInPlace()
async function remove(item: VaultItemRow) {
  const putBack = await brain.deleteVaultItem(item.id)
  undoable.offer(messages.undo.deleted(item.title), putBack, { list: 'from-vault' })
}
</script>
