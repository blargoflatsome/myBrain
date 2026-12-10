<template>
  <!-- SPEC §5 Tasks, Sub-tasks: completing a Parent Task with open steps completes them too, so it asks first. -->
  <ConfirmDialog ref="dialog" :heading="m.heading(open)" :body="m.body" :confirm-label="m.confirm" :keep-label="m.keep" @confirm="confirm" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { messages } from '@/messages'
import { readRows } from '@/sync/useRows'
import type { TaskRow } from '@/sync/types'
import { openSubtasks } from '@/tasks/subtasks'

const m = messages.tasks.subtasks.confirmComplete
const emit = defineEmits<{ confirm: [task: TaskRow] }>()
const dialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const task = ref<TaskRow | null>(null)
const open = ref(0)

/**
 * Cross the task off: straight away when it has no open steps (`done()` is called), else after asking. Returns whether
 * it asked.
 */
async function ask(t: TaskRow, done: () => void | Promise<void>): Promise<boolean> {
  const steps = t.parent_id ? [] : openSubtasks(t.id, await readRows('tasks'))
  if (!steps.length) {
    await done()
    return false
  }
  task.value = t
  open.value = steps.length
  dialog.value?.open()
  return true
}
function confirm() {
  const t = task.value
  dialog.value?.close()
  task.value = null
  if (t) emit('confirm', t)
}
defineExpose({ ask })
</script>
