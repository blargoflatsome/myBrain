<template>
  <div class="flex flex-col gap-8" data-testid="habit-fields">
    <!-- SPEC §5 Habits: notes right under the title, like a task's (never folded away). -->
    <NotesEditor v-model="notes" :label="messages.capture.notesLabel" :test-id="notesTestId" />
    <fieldset class="flex flex-col gap-8" data-testid="habit-how-often">
      <legend class="sr-only">{{ f.howOften }}</legend>
      <ScheduleFields v-model:week-interval="weekInterval" v-model:monthly="monthly" v-model:weekdays="weekdays" v-model:start-date="startDate" :min-start="minStart" :surface="surface" />
    </fieldset>

    <MoreOptions :title="f.reminders" :summary="m.editor.remindersHint" :start-open="remindersOpen" test-id="habit-reminders">
      <div class="grid gap-4 sm:grid-cols-2">
        <TimeInput v-model="notifyTime" :label="m.editor.notifyTime" :surface="surface" />
        <label :class="fieldLabel">
          <span class="pb-2">{{ m.editor.timer }}</span>
          <SelectField v-model="timer" :surface="surface" class="disabled:opacity-50" :disabled="!notifyTime">
            <option :value="null">{{ m.editor.timerNone }}</option>
            <option v-for="t in TIMER_OPTIONS" :key="t" :value="t">{{ m.editor.timerOptions[t] }}</option>
          </SelectField>
        </label>
      </div>
      <p class="-mt-2 text-xs text-muted">{{ m.editor.timerHint }}</p>
      <label class="flex items-start gap-3">
        <CheckBox v-model="isPriority" class="mt-1" />
        <span>
          <span class="font-medium">{{ m.editor.priority }}</span>
          <span class="block text-sm text-muted">{{ m.editor.priorityHint }}</span>
        </span>
      </label>
    </MoreOptions>

    <slot name="more" />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Habits and Quick capture: the habit form shared by the habit editor and Capture. Notes come first,
// right under the title; how often sits with the days it repeats on and when it starts; reminders (time, timer,
// Priority) fold away in their own Reminders section, open by itself when one is set. Extra room between sections.
import SelectField from '@/components/SelectField.vue'
import CheckBox from '@/components/CheckBox.vue'
import { watch } from 'vue'
import ScheduleFields from '@/components/ScheduleFields.vue'
import TimeInput from '@/components/TimeInput.vue'
import MoreOptions from '@/components/MoreOptions.vue'
import NotesEditor from '@/components/NotesEditor.vue'
import { messages } from '@/messages'
import { TIMER_OPTIONS } from '@/habits/rules'
import { fieldLabel, type FieldSurface } from '@/ui/styles'

withDefaults(defineProps<{ minStart: string; surface: FieldSurface; remindersOpen?: boolean; notesTestId?: string }>(), { notesTestId: 'habit-notes' })
const notes = defineModel<string>('notes', { required: true })
// jscpd:ignore-start
const weekInterval = defineModel<number>('weekInterval', { required: true })
const monthly = defineModel<boolean>('monthly', { required: true })
const weekdays = defineModel<number[]>('weekdays', { required: true })
const startDate = defineModel<string>('startDate', { required: true })
// jscpd:ignore-end
const notifyTime = defineModel<string>('notifyTime', { required: true })
const timer = defineModel<number | null>('timer', { required: true })
const isPriority = defineModel<boolean>('isPriority', { required: true })

const m = messages.habits
const f = messages.forms

// A timer starts at the reminder time, so it needs one.
watch(notifyTime, (t) => {
  if (!t) timer.value = null
})
</script>
