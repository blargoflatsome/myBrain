<template>
  <DateInput v-model="dueBy" :label="d.label" :hint="d.hint" :surface="surface" />
  <ChoiceChips v-if="dueBy" v-model="warnDays" :label="d.warnLabel" :options="warnOptions" test-id="task-warn-days" />
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Due by: a deadline beside the planned day, with its early reminder once there is one.
import type { FieldSurface } from '@/ui/styles'
import ChoiceChips from '@/components/ChoiceChips.vue'
import DateInput from '@/components/DateInput.vue'
import { WARN_DAYS } from '@/tasks/rules'
import { messages } from '@/messages'

defineProps<{ surface: FieldSurface }>()
const dueBy = defineModel<string>('dueBy', { required: true })
const warnDays = defineModel<number>('warnDays', { required: true })
const d = messages.tasks.deadline
const warnOptions = WARN_DAYS.map((days) => ({ value: days as number, label: d.warn(days) }))
</script>
