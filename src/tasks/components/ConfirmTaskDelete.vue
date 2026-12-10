<template>
  <!-- SPEC §2 Confirm before impact: a task can hold notes, steps and tags, so deleting one always asks first. -->
  <ConfirmDialog
    ref="dialog"
    :heading="m.heading"
    :body="m.body(task?.title ?? '')"
    :confirm-label="m.confirm"
    :keep-label="m.keep"
    @confirm="confirm"
  />
</template>

<script setup lang="ts">
// The one "Delete this task?" window, shared by the Tasks page, the calendar's task window and the Dashboard's stuck task.
import { ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { messages } from '@/messages'

const m = messages.tasks.confirmDelete
const emit = defineEmits<{ confirm: [id: string] }>()

const dialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const task = ref<{ id: string; title: string } | null>(null)

function open(t: { id: string; title: string }) {
  task.value = t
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
