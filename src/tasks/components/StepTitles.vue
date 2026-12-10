<template>
  <fieldset class="flex flex-col gap-2" data-testid="editor-steps">
    <legend class="pb-2 text-sm font-medium">{{ m.editorSteps }}</legend>
    <p v-if="!titles.length && !existing" class="-mt-1 text-xs text-muted">{{ m.editorStepsHint }}</p>
    <p v-if="existing" class="-mt-1 text-xs text-muted">{{ m.editorHas(existing) }}</p>
    <ol ref="list" class="flex flex-col gap-2">
      <li v-for="(_, i) in titles" :key="i" class="flex items-center gap-1.5">
        <!-- eslint-disable-next-line vue/no-restricted-html-elements -- a step's title box -->
        <input
          v-model="titles[i]"
          maxlength="500"
          :aria-label="m.stepLabel(existing + i + 1)"
          :placeholder="m.stepLabel(existing + i + 1)"
          :class="[field, 'min-w-0 flex-1']"
          data-testid="editor-step"
          @keydown.enter.prevent="addRow(i + 1)"
        >
        <AppButton kind="bare" :class="rowDelete" :aria-label="m.removeStepRow(existing + i + 1)" @click="removeRow(i)">
          <AppIcon name="close" size="size-5" />
        </AppButton>
      </li>
    </ol>
    <AppButton kind="small" class="self-start border-dashed" :disabled="full" data-testid="editor-add-step" @click="addRow(titles.length)">
      <AppIcon name="plus" />{{ m.addStepRow }}
    </AppButton>
    <p v-if="full" class="text-sm text-muted">{{ m.full }}</p>
  </fieldset>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Sub-tasks: the task editor's Steps, like a routine's: type a title per step, saved with the task.
// Reordering, opening and deleting steps happen on the Parent Task's page.
import { computed, nextTick, ref } from 'vue'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { MAX_SUBTASKS } from '@/tasks/subtasks'
import { messages } from '@/messages'
import { field, rowDelete } from '@/ui/styles'

const props = withDefaults(defineProps<{ /** Steps the task has already. */ existing?: number }>(), { existing: 0 })
const titles = defineModel<string[]>({ required: true })
const m = messages.tasks.subtasks
const list = ref<HTMLOListElement | null>(null)
const full = computed(() => props.existing + titles.value.length >= MAX_SUBTASKS)

/** A new blank step at `at`, focused, so Enter in one step starts the next. */
async function addRow(at: number) {
  if (full.value) return
  titles.value.splice(at, 0, '')
  await nextTick()
  list.value?.querySelectorAll('input')[at]?.focus()
}
async function removeRow(i: number) {
  titles.value.splice(i, 1)
  await nextTick()
  const inputs = list.value?.querySelectorAll('input')
  inputs?.[Math.min(i, inputs.length - 1)]?.focus()
}
</script>
