<template>
  <ChoiceChips
    :label="m.betterLabel"
    :options="options"
    :model-value="better === null ? null : better ? 'yes' : 'no'"
    wide
    test-id="journal-better-question"
    @update:model-value="answer($event === 'yes')"
  />
</template>

<script setup lang="ts">
// SPEC §5 Journal: "Was today better than yesterday?" Yes or No; tapping the chosen answer again clears it.
import ChoiceChips from '@/components/ChoiceChips.vue'
import { ref, watch } from 'vue'
import { useBrainStore } from '@/stores/brain'
import { messages } from '@/messages'
import type { JournalEntryRow } from '@/sync/types'

const props = defineProps<{ date: string; entry?: JournalEntryRow }>()
/** busy: the answer is being stored (for the journal's save status). */
const emit = defineEmits<{ busy: [on: boolean] }>()
const brain = useBrainStore()
const m = messages.journal
const options = [
  { value: 'yes', label: m.yes },
  { value: 'no', label: m.no },
] as const

const better = ref<boolean | null>(props.entry?.better_than_yesterday ?? null)
watch(
  () => props.entry?.better_than_yesterday,
  (v) => (better.value = v ?? null),
)
async function answer(value: boolean) {
  better.value = better.value === value ? null : value
  emit('busy', true)
  await brain.saveJournalFields(props.date, { better_than_yesterday: better.value })
  emit('busy', false)
}
</script>
