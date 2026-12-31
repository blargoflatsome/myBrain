<template>
  <div v-if="task.status === 'open'" :class="links ? 'contents' : 'flex flex-col gap-2'" data-testid="task-blocked">
    <div v-if="blocked" class="flex w-full flex-col gap-2">
      <p v-if="task.blocked_reason" class="text-sm whitespace-pre-line [overflow-wrap:anywhere]" data-testid="blocked-reason">{{ task.blocked_reason }}</p>
      <p class="text-xs text-muted" data-testid="blocked-since">{{ m.since(dayLabel(dayOf(task.blocked_at!, deviceTimeZone()))) }}</p>
    </div>
    <div :class="links ? 'contents' : 'flex flex-wrap gap-2'">
      <AppButton v-if="blocked" :kind="links ? 'quiet' : 'row'" data-testid="task-unblock" @click="emit('unblock')">{{ m.unblock }}</AppButton>
      <AppButton :kind="links ? 'quiet' : 'row'" data-testid="task-block" @click="emit('block')">{{ blocked ? m.editReason : m.heading }}</AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Blocked: why an open task is blocked and since when, with Unblock and Edit reason; Mark as blocked when it isn't.
import { computed } from 'vue'
import AppButton from '@/components/AppButton.vue'
import type { TaskRow } from '@/sync/types'
import { isBlocked } from '@/tasks/rules'
import { dayOf, deviceTimeZone } from '@/time/days'
import { dayLabel } from '@/ui/dates'
import { messages } from '@/messages'

const props = defineProps<{
  task: TaskRow
  /** Quiet links like an editor's Delete, laid out by the row they sit in. */
  links?: boolean
}>()
const emit = defineEmits<{ block: []; unblock: [] }>()
const m = messages.tasks.blocked
const blocked = computed(() => isBlocked(props.task))
</script>
