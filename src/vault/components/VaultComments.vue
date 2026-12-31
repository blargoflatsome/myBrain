<template>
  <AppDialog ref="dialog" flush :aria-label="item ? `${m.heading}: ${item.title}` : m.heading" data-testid="vault-comments" @close="emit('close')">
    <div v-if="item" class="flex max-h-[85dvh] flex-col">
      <div class="border-b border-line p-4 pr-14">
        <p class="text-xs text-muted">{{ m.heading }}</p>
        <h2 class="line-clamp-2 font-semibold [overflow-wrap:anywhere]">{{ item.title }}</h2>
      </div>

      <VaultTalk ref="talk" :key="item.id" :item="item" :linked="linked">
        <div v-if="notes" class="flex flex-col items-start text-sm text-muted">
          <p ref="notesEl" class="whitespace-pre-line [overflow-wrap:anywhere]" :class="allNotes ? '' : 'line-clamp-2'">{{ notes }}</p>
          <AppButton v-if="notesCut" kind="link" :aria-expanded="allNotes" @click="allNotes = !allNotes">{{ allNotes ? m.lessNotes : m.moreNotes }}</AppButton>
        </div>
      </VaultTalk>
    </div>
    <CloseX @click="dialog?.close()" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 The Vault, Comments: the window where people sharing a bucket talk about one item. The title and the writing
// box stay in view; only the conversation (VaultTalk), with the item's notes first, scrolls.
import { computed, nextTick, ref, watch } from 'vue'
import AppButton from '@/components/AppButton.vue'
import AppDialog from '@/components/AppDialog.vue'
import CloseX from '@/components/CloseX.vue'
import { plainText } from '@/journal/body'
import { messages } from '@/messages'
import type { VaultItemRow } from '@/sync/types'
import VaultTalk from '@/vault/components/VaultTalk.vue'

/** `linked`: the comment an alert's link named, shown first. */
const props = defineProps<{ item: VaultItemRow | null; linked: string | null }>()
const emit = defineEmits<{ close: [] }>()
const m = messages.vault.comments

const notes = computed(() => plainText(props.item?.notes ?? '').trim())
const allNotes = ref(false)
const notesEl = ref<HTMLElement | null>(null)
/** The notes run past the two lines shown, so there's more to open. */
const notesCut = ref(false)
const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const talk = ref<InstanceType<typeof VaultTalk> | null>(null)
watch(
  () => [props.item?.id, props.linked] as const,
  async ([id, linked], old) => {
    if (id !== old?.[0]) allNotes.value = false
    if (!id) return dialog.value?.close()
    await nextTick()
    dialog.value?.showModal()
    if (id !== old?.[0]) notesCut.value = !!notesEl.value && notesEl.value.scrollHeight > notesEl.value.clientHeight
    if (linked) await talk.value?.show(linked, true)
  },
  { immediate: true, flush: 'post' },
)
</script>
