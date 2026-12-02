<template>
  <ImportantStar :on="on" :of="shortDay(date)" test-id="journal-important" @update:on="toggle" />
</template>

<script setup lang="ts">
// SPEC §5 Journal: mark a day Important with the Important star (SPEC §2), to find it again with Search's Important filter.
import { ref, watch } from 'vue'
import { useBrainStore } from '@/stores/brain'
import type { JournalEntryRow } from '@/sync/types'
import { shortDay } from '@/ui/dates'
import ImportantStar from '@/components/ImportantStar.vue'

const props = defineProps<{ date: string; entry?: JournalEntryRow }>()
/** busy: the mark is being stored (for the journal's save status). */
const emit = defineEmits<{ busy: [on: boolean] }>()
const brain = useBrainStore()

// Shown at once, before the save lands, so the press always answers (SPEC §2 Buttons answer every press).
const on = ref(!!props.entry?.important)
watch(
  () => props.entry?.important,
  (v) => (on.value = !!v),
)
async function toggle() {
  on.value = !on.value
  emit('busy', true)
  try {
    await brain.markJournalImportant(props.date, on.value)
  } catch {
    // Not saved: show what's really stored, rather than a mark that isn't there.
    on.value = !!props.entry?.important
  } finally {
    emit('busy', false)
  }
}
</script>
