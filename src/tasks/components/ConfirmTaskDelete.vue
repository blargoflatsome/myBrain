<template>
  <!-- SPEC §2 Confirm before impact: a task can hold notes, steps and tags, so deleting one always asks first. A Parent Task says how many steps go with it; a sub-task asks "Delete this step?". -->
  <ConfirmDialog
    ref="dialog"
    :heading="heading"
    :body="body"
    :confirm-label="m.confirm"
    :keep-label="m.keep"
    @confirm="confirm"
  />
</template>

<script setup lang="ts">
// The one "Delete this task?" window, shared by the Tasks page, the calendar's task window, the Dashboard's stuck task
// and the Parent Task's page (SPEC §5 Tasks, Sub-tasks).
import { computed, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { messages } from '@/messages'
import { readRows } from '@/sync/useRows'
import { subtaskCount } from '@/tasks/subtasks'

const emit = defineEmits<{ confirm: [id: string] }>()

const dialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const task = ref<{ id: string; title: string } | null>(null)
const steps = ref(0)
const isStep = ref(false)

const m = computed(() => (isStep.value ? messages.tasks.subtasks.confirmDelete : steps.value ? messages.tasks.subtasks.confirmDeleteParent : messages.tasks.confirmDelete))
const heading = computed(() => (typeof m.value.heading === 'function' ? m.value.heading(steps.value) : m.value.heading))
const body = computed(() => m.value.body(task.value?.title ?? ''))

async function open(t: { id: string; title: string }) {
  const all = await readRows('tasks')
  task.value = t
  isStep.value = !!all.find((r) => r.id === t.id)?.parent_id
  steps.value = isStep.value ? 0 : subtaskCount(t.id, all)
  dialog.value?.open()
}
function confirm() {
  const t = task.value
  dialog.value?.close()
  task.value = null
  if (t) emit('confirm', t.id)
}
defineExpose({ open })
</script>
