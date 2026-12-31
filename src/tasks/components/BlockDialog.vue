<template>
  <EditorDialog :open="!!task" :heading="task?.blocked_at ? m.editHeading : m.heading" :save-label="task?.blocked_at ? m.saveReason : m.block" :close-label="messages.tasks.editor.close" test-id="block-form" @save="save" @close="task = null">
    <p class="text-muted [overflow-wrap:anywhere]">{{ m.body(task?.title ?? '') }}</p>
    <label :class="fieldLabel">
      <span>{{ m.reasonLabel }}</span>
      <TextArea v-model="reason" class="[field-sizing:content]" rows="3" :maxlength="BLOCKED_REASON_MAX" data-testid="block-reason" />
    </label>
  </EditorDialog>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Blocked: the one window that marks a task or step blocked, or changes why, shared by the Tasks page, the
// task editor and the Parent Task's and step's pages.
import { ref } from 'vue'
import EditorDialog from '@/components/EditorDialog.vue'
import TextArea from '@/components/TextArea.vue'
import { useBrainStore } from '@/stores/brain'
import type { TaskRow } from '@/sync/types'
import { BLOCKED_REASON_MAX } from '@/tasks/rules'
import { messages } from '@/messages'
import { fieldLabel } from '@/ui/styles'

const m = messages.tasks.blocked
const brain = useBrainStore()
const task = ref<TaskRow | null>(null)
const reason = ref('')

function open(t: TaskRow) {
  reason.value = t.blocked_reason ?? ''
  task.value = t
}
async function save() {
  if (task.value) await brain.blockTask(task.value.id, reason.value)
  task.value = null
}
defineExpose({ open })
</script>
