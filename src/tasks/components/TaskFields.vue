<template>
  <!-- SPEC §5 Forms: a task's date, notes and priority, the same in Capture and the task editor. -->
  <DateInput :model-value="dueDate" :label="m.taskDateLabel" :hint="m.taskDateHint" :input-class="fieldClass" @update:model-value="emit('update:dueDate', $event)" />
  <div class="flex flex-col gap-2">
    <NotesEditor ref="notesEditor" :model-value="notes" :label="m.notesLabel" :test-id="notesTestId" @update:model-value="emit('update:notes', $event)" />
    <!-- SPEC §5 Tasks, Steps: a checklist at the end of the notes, with the cursor on its first line. -->
    <button v-if="!hasSteps && !subtask" type="button" :class="[rowAction, 'self-start']" data-testid="add-steps" @click="addSteps">
      <AppIcon name="checklist" />{{ t.steps.addSteps }}
    </button>
  </div>
  <!-- SPEC §5 Tasks, Sub-tasks: a sub-task has no priority of its own; `priority` is its Parent Task's, which decides its reminder. -->
  <PriorityPicker v-if="!subtask" :model-value="priority" @update:model-value="emit('update:priority', $event)" />
  <!-- SPEC §5 High-priority tasks: a High task with a date can have a full-screen reminder. -->
  <div v-if="priority === HIGH && dueDate" class="flex flex-col" data-testid="task-reminder">
    <TimeInput v-field-error="reminderError" :model-value="reminderTime" :label="t.reminderLabel" :input-class="fieldClass" @update:model-value="emit('update:reminderTime', $event)" />
    <p class="pt-1 text-sm text-muted">{{ t.reminderHint }}</p>
    <FieldError :of="reminderError" class="pt-1" />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Forms: the one task form (Capture and the task editor); the editor adds tags after it.
import DateInput from '@/components/DateInput.vue'
import NotesEditor from '@/components/NotesEditor.vue'
import TimeInput from '@/components/TimeInput.vue'
import FieldError from '@/components/FieldError.vue'
import { vFieldError, type FieldError as FieldErrorState } from '@/composables/useFieldError'
import PriorityPicker from '@/tasks/components/PriorityPicker.vue'
import { HIGH } from '@/tasks/rules'
import { messages } from '@/messages'
import { field, rowAction } from '@/ui/styles'
import AppIcon from '@/components/AppIcon.vue'
import { computed, nextTick, ref } from 'vue'
import { addStep, stepCount } from '@/tasks/steps'

const props = withDefaults(
  defineProps<{ dueDate: string; notes: string; priority: number; reminderTime?: string; reminderError: FieldErrorState; fieldClass?: string; notesTestId?: string; subtask?: boolean }>(),
  { reminderTime: '', fieldClass: field, notesTestId: 'task-notes', subtask: false },
)
const emit = defineEmits<{ 'update:dueDate': [value: string]; 'update:notes': [value: string]; 'update:priority': [value: number]; 'update:reminderTime': [value: string] }>()
const m = messages.capture
const t = messages.tasks
const hasSteps = computed(() => !!stepCount(props.notes))
const notesEditor = ref<{ focusEnd: () => void } | null>(null)
async function addSteps() {
  emit('update:notes', addStep(props.notes, ''))
  // The editor takes the new notes on the next update; then the cursor goes to the new step.
  await nextTick()
  await nextTick()
  notesEditor.value?.focusEnd()
}
</script>
