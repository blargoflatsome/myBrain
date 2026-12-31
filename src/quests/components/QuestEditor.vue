<template>
  <!-- jscpd:ignore-start -->
  <EditorDialog
    :open="!!quest"
    :heading="isNew ? m.editor.newHeading : m.editor.heading"
    :save-label="m.editor.save"
    :close-label="m.editor.close"
    :delete-label="isNew ? null : m.editor.delete"
    @save="save"
    @delete="deleteNow"
    @close="emit('close')"
  >
    <!-- jscpd:ignore-end -->
    <TitleField v-model="title" :label="m.editor.title" :error="titleError" hashtags />
    <QuestFields v-model:energy="energy" v-model:time="time" v-model:details="details" />
    <TagInput v-model="tags.names.value" />
  </EditorDialog>
</template>

<script setup lang="ts">
// Edit a quest: title, the shared quest fields (QuestFields), then tags; Delete asks first (SPEC §2 Confirm before impact).
import EditorDialog from '@/components/EditorDialog.vue'
import { computed, ref, watch } from 'vue'
import type { EnergyLevel, QuestRow, TimeBucket } from '@/sync/types'
import { messages } from '@/messages'
import QuestFields from '@/quests/components/QuestFields.vue'
import TitleField from '@/components/TitleField.vue'
import { useFieldError } from '@/composables/useFieldError'
import { storedNotes } from '@/journal/body'
import TagInput from '@/tags/components/TagInput.vue'
import { useItemTags } from '@/tags/useItemTags'

const props = withDefaults(defineProps<{ quest: QuestRow | null; isNew?: boolean }>(), { isNew: false })
const emit = defineEmits<{ save: [QuestRow, string[]]; delete: [QuestRow]; close: [] }>()
const m = messages.quests

const title = ref('')
// SPEC §5 Forms: an empty title is refused, beside the title box.
const titleError = useFieldError()
const details = ref('')
const energy = ref<EnergyLevel | null>(null)
const time = ref<TimeBucket | null>(null)
const tags = useItemTags('quest', computed(() => props.quest?.id))

watch(
  () => props.quest,
  (q) => {
    if (!q) return
    titleError.clear()
    title.value = q.title
    details.value = q.details ?? ''
    energy.value = q.energy_level ?? null
    time.value = q.time_bucket ?? null
  },
)

async function save() {
  if (!props.quest) return
  if (!title.value.trim()) return titleError.refuse(messages.forms.titleNeeded)
  emit('save', {
    ...props.quest,
    title: title.value.trim(),
    details: storedNotes(details.value),
    energy_level: energy.value,
    time_bucket: time.value,
  }, tags.names.value)
}

function deleteNow() {
  if (props.quest) emit('delete', props.quest)
}

</script>
