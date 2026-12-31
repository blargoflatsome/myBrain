<template>
  <!-- SPEC §5 Forms: a task's date, notes and priority, the same in Capture and the task editor. -->
  <DateInput :model-value="dueDate" :label="m.taskDateLabel" :hint="m.taskDateHint" :surface="surface" @update:model-value="emit('update:dueDate', $event)" />
  <!-- SPEC §5 Tasks, Due by: a deadline beside the planned day; a sub-task has none. -->
  <DueByFields v-if="!subtask && !folded" v-model:due-by="dueBy" v-model:warn-days="warnDays" :surface="surface" />
  <div class="flex flex-col gap-2">
    <NotesEditor :model-value="notes" :label="m.notesLabel" :test-id="notesTestId" @update:model-value="emit('update:notes', $event)" />
  </div>
  <!-- SPEC §5 Tasks, Sub-tasks: a sub-task has no priority of its own; `priority` is its Parent Task's, which decides its reminder. -->
  <PriorityPicker v-if="!subtask" :model-value="priority" @update:model-value="emit('update:priority', $event)" />
  <IncludeInQuests v-if="!folded" v-model="includeInQuests" />
  <!-- SPEC §5 High-priority tasks: a High task with a date can have a full-screen reminder. -->
  <div v-if="priority === HIGH && dueDate" class="flex flex-col" data-testid="task-reminder">
    <TimeInput v-field-error="reminderError" :model-value="reminderTime" :label="t.reminderLabel" :surface="surface" @update:model-value="emit('update:reminderTime', $event)" />
    <p class="pt-1 text-sm text-muted">{{ t.reminderHint }}</p>
    <FieldError :of="reminderError" class="pt-1" />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Forms: the one task form (Capture and the task editor); the editor adds tags and steps after it. Capture passes
// `folded` and puts the rest in TaskMoreFields.
import type { FieldSurface } from '@/ui/styles'
import DateInput from '@/components/DateInput.vue'
import NotesEditor from '@/components/NotesEditor.vue'
import TimeInput from '@/components/TimeInput.vue'
import FieldError from '@/components/FieldError.vue'
import { vFieldError, type FieldError as FieldErrorState } from '@/composables/useFieldError'
import DueByFields from '@/tasks/components/DueByFields.vue'
import IncludeInQuests from '@/tasks/components/IncludeInQuests.vue'
import PriorityPicker from '@/tasks/components/PriorityPicker.vue'
import { HIGH, WARN_DAYS_DEFAULT } from '@/tasks/rules'
import { messages } from '@/messages'

withDefaults(
  defineProps<{ dueDate: string; notes: string; priority: number; reminderTime?: string; reminderError: FieldErrorState; surface?: FieldSurface; notesTestId?: string; subtask?: boolean; folded?: boolean }>(),
  { reminderTime: '', surface: 'card', notesTestId: 'task-notes', subtask: false, folded: false },
)
const includeInQuests = defineModel<boolean>('includeInQuests', { default: false })
const dueBy = defineModel<string>('dueBy', { default: '' })
const warnDays = defineModel<number>('warnDays', { default: WARN_DAYS_DEFAULT })
const emit = defineEmits<{ 'update:dueDate': [value: string]; 'update:notes': [value: string]; 'update:priority': [value: number]; 'update:reminderTime': [value: string] }>()
const m = messages.capture
const t = messages.tasks
</script>
