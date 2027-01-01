<template>
  <li class="flex flex-col gap-2 rounded-2xl border border-line bg-task-card p-3" :data-testid="`task-${task.id}`">
    <div class="flex items-start gap-3">
      <CheckCircle :on="done" :draw-in="justDone" :label="done ? m.uncross(task.title) : m.crossOff(task.title)" data-testid="task-toggle" @click="emit('toggle')" />
      <AppButton kind="bare" class="flex min-w-0 flex-1 flex-col items-start gap-1 text-left" @click="emit('edit')">
        <span
          class="text-base break-words transition-colors"
          :class="[done ? 'text-muted line-through' : '', carried && !done ? 'font-medium text-carried' : '']"
          data-testid="task-title"
        >
          {{ task.title }}
        </span>
        <!-- SPEC §5 Tasks, Sub-tasks: a scheduled sub-task shows its Parent Task's name beneath its own title. -->
        <span v-if="task.parent_id" class="text-xs text-muted [overflow-wrap:anywhere]" data-testid="task-parent">{{ parentTitle }}</span>
        <!-- SPEC §5 High-priority tasks: a High task shows the Priority label priority habits have, and its reminder time. -->
        <span v-else-if="priority === 'high'" class="flex flex-wrap items-center gap-x-1.5 text-xs text-carried" data-testid="task-priority">
          <span><AppIcon name="alert" class="mr-1" />{{ messages.habits.priorityBadge }}</span>
          <span v-if="task.reminder_time" class="text-muted tabular-nums" data-testid="task-reminder-time">· {{ timeLabel(task.reminder_time) }}</span>
        </span>
        <span v-else class="flex items-center gap-1.5 text-xs text-muted" data-testid="task-priority">
          <span class="size-2 rounded-full" :class="dot[priority]" aria-hidden="true" />
          {{ m.priority[priority] }}
        </span>
        <TaskDeadline :task="task" :today="today" />
      </AppButton>
      <!-- A sub-task is deleted only from its Parent Task's list (SPEC §5 Tasks, Sub-tasks). -->
      <RowDelete v-if="!task.parent_id" :label="m.deleteLabel(task.title)" @click="emit('delete')" />
    </div>
    <!-- SPEC §5 Tasks, Sub-tasks: a Parent Task shows how many of its steps are done and opens its page. -->
    <RouterLink
      v-if="progress"
      :to="{ name: 'task', params: { id: task.id } }"
      class="ml-11 flex min-h-11 items-center gap-1.5 self-start text-sm"
      :class="progress.done === progress.total ? 'text-done' : 'text-muted'"
      :aria-label="`${m.steps.showFor(task.title)}: ${m.steps.count(progress.done, progress.total)}`"
      data-testid="task-step-count"
    >
      <AppIcon name="checklist" />{{ m.steps.count(progress.done, progress.total) }}
    </RouterLink>
    <!-- SPEC §5 Tasks, Sub-tasks, Break it down: only with no sub-tasks and a checklist in the notes. -->
    <AppButton v-if="breakable" kind="row" class="ml-11 self-start" data-testid="task-break-down" @click="emit('breakdown')">{{ m.breakDown }}</AppButton>
    <TaskBlocked v-if="isBlocked(task)" :task="task" class="ml-11" @block="emit('block')" @unblock="emit('unblock')" />
    <p v-if="carried === 1" class="text-sm text-muted">{{ m.carriedOnce }}</p>
    <template v-else-if="needsDecision(task, today)">
      <p class="text-sm text-muted">{{ m.carriedMany(carried) }}</p>
      <!-- SPEC §5 Tasks: easy ways out, one tap each, with Undo. -->
      <div class="flex flex-wrap gap-2">
        <!-- Near its deadline it stays on Today wherever it's planned, so moving it would change nothing (Due by). -->
        <template v-if="!deadlineNear(task, today)">
          <AppButton kind="row" data-testid="task-tomorrow" @click="emit('tomorrow')">{{ m.moveTomorrow }}</AppButton>
          <AppButton kind="row" data-testid="task-undated" @click="emit('undated')">{{ m.moveUndated }}</AppButton>
        </template>
        <AppButton v-if="!task.parent_id" kind="row" @click="emit('cancel')">{{ m.cancel }}</AppButton>
      </div>
    </template>
  </li>
</template>

<script setup lang="ts">
// One task (SPEC §5 Tasks): cross off, priority dot, carry-over colour, the title opens the editor, the trash can
// deletes (SPEC §2 Rows look alike); after two carry-overs, Tomorrow, Undated and Cancel task. A Parent Task shows its step
// count; Break it down turns a checklist in the notes into steps (SPEC §5 Tasks, Sub-tasks). A blocked one says why.
import AppButton from '@/components/AppButton.vue'
import { computed, ref, watch } from 'vue'
import type { TaskRow } from '@/sync/types'
import { RouterLink } from 'vue-router'
import { stepCount } from '@/tasks/steps'
import TaskBlocked from '@/tasks/components/TaskBlocked.vue'
import TaskDeadline from '@/tasks/components/TaskDeadline.vue'
import { carryOverCount, deadlineNear, isBlocked, needsDecision, priorityKey } from '@/tasks/rules'
import { messages } from '@/messages'
import { priorityDot } from '@/ui/styles'
import CheckCircle from '@/components/CheckCircle.vue'
import AppIcon from '@/components/AppIcon.vue'
import { timeLabel } from '@/ui/dates'
import RowDelete from '@/components/RowDelete.vue'

const props = defineProps<{ task: TaskRow; today: string; progress?: { done: number; total: number } | null; parentTitle?: string | null }>()
const emit = defineEmits<{ toggle: []; edit: []; delete: []; cancel: []; tomorrow: []; undated: []; breakdown: []; block: []; unblock: [] }>()
const m = messages.tasks

const carried = computed(() => carryOverCount(props.task, props.today))
const done = computed(() => props.task.status === 'done')
// SPEC §5 Celebrations: the check mark draws itself in when I cross a task off.
const justDone = ref(false)
watch(done, (now, before) => {
  justDone.value = now && !before
})
const priority = computed(() => priorityKey(props.task.priority))

// A checklist in the notes of a task with no steps of its own can be broken down.
const breakable = computed(() => !props.progress && !props.task.parent_id && !!stepCount(props.task.notes))
const dot = priorityDot
</script>
