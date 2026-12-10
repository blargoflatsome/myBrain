<template>
  <!-- SPEC §5 Tasks, Sub-tasks, Break it down: "Turn N checklist items into steps?" before the checklist goes. -->
  <ConfirmDialog ref="dialog" :heading="m.heading(count)" :body="m.body" :confirm-label="m.confirm" :keep-label="m.keep" @confirm="confirm" />
  <p v-if="problem" role="alert" class="text-sm text-carried" data-testid="break-down-problem">{{ problem }}</p>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { messages } from '@/messages'
import { findRow } from '@/sync/useRows'
import { useBrainStore } from '@/stores/brain'
import { stepCount } from '@/tasks/steps'

const m = messages.tasks.breakConfirm
const brain = useBrainStore()
const dialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const count = ref(0)
const id = ref<string | null>(null)
const problem = ref('')

/** Ask about the task's checklist (over 20 items is refused with a message, nothing to confirm). */
async function ask(taskId: string) {
  problem.value = ''
  const task = await findRow('tasks', taskId)
  const steps = stepCount(task?.notes)
  if (!task || !steps) return
  if (steps.total > 20) {
    problem.value = messages.tasks.breakTooMany
    return
  }
  id.value = taskId
  count.value = steps.total
  dialog.value?.open()
}
async function confirm() {
  dialog.value?.close()
  if (!id.value) return
  const answer = await brain.breakItDown(id.value)
  if (answer === 'too_many') problem.value = messages.tasks.breakTooMany
}
defineExpose({ ask })
</script>
