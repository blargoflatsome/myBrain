<template>
  <span v-if="text" class="flex items-center gap-1.5 text-xs" :class="late ? 'text-carried' : 'text-muted'" data-testid="task-deadline">
    <AppIcon v-if="late" name="alert" />{{ text }}
  </span>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Due by: an open task's deadline, on its row and its page; marked overdue once the day has passed.
import AppIcon from '@/components/AppIcon.vue'
import { computed } from 'vue'
import type { TaskRow } from '@/sync/types'
import { overdueDays } from '@/tasks/rules'
import { addDays } from '@/time/days'
import { dayLabel } from '@/ui/dates'
import { messages } from '@/messages'

const props = defineProps<{ task: TaskRow; today: string }>()
const m = messages.tasks.deadline
const late = computed(() => overdueDays(props.task, props.today) > 0)
const text = computed(() => {
  const by = props.task.due_by
  if (!by || props.task.status !== 'open') return null
  if (late.value) return m.overdue(dayLabel(by, props.today))
  if (by === props.today) return m.dueToday
  return by === addDays(props.today, 1) ? m.dueTomorrow : m.dueBy(dayLabel(by, props.today))
})
</script>
