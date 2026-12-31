<template>
  <MoreOptions :summary="messages.capture.taskMoreSummary" :start-open="open" test-id="task-more">
    <DueByFields v-model:due-by="dueBy" v-model:warn-days="warnDays" :surface="surface" />
    <TagInput v-model="tags" />
    <StepTitles v-model="steps" />
    <IncludeInQuests v-model="includeInQuests" />
  </MoreOptions>
</template>

<script setup lang="ts">
// SPEC §5 Quick capture: the rest of the task form, folded away in Capture so it stays quick (the task editor shows
// everything). It opens by itself when something in it is filled in, and emptying that again never closes it on me.
import type { FieldSurface } from '@/ui/styles'
import { ref, watch } from 'vue'
import MoreOptions from '@/components/MoreOptions.vue'
import TagInput from '@/tags/components/TagInput.vue'
import DueByFields from '@/tasks/components/DueByFields.vue'
import IncludeInQuests from '@/tasks/components/IncludeInQuests.vue'
import StepTitles from '@/tasks/components/StepTitles.vue'
import { messages } from '@/messages'

defineProps<{ surface: FieldSurface }>()
const dueBy = defineModel<string>('dueBy', { required: true })
const warnDays = defineModel<number>('warnDays', { required: true })
const tags = defineModel<string[]>('tags', { required: true })
const steps = defineModel<string[]>('steps', { required: true })
const includeInQuests = defineModel<boolean>('includeInQuests', { required: true })

const filled = () => !!(dueBy.value || tags.value.length || steps.value.length || includeInQuests.value)
const open = ref(filled())
watch(filled, (now) => {
  if (now) open.value = true
})
</script>
