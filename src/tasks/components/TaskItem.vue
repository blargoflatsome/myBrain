<template>
  <li class="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3" :data-testid="`task-${task.id}`">
    <div class="flex items-start gap-3">
      <CheckCircle :on="done" :draw-in="justDone" :label="done ? m.uncross(task.title) : m.crossOff(task.title)" data-testid="task-toggle" @click="emit('toggle')" />
      <button type="button" class="flex min-w-0 flex-1 flex-col items-start gap-1 text-left" @click="emit('edit')">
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
      </button>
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
    <!-- SPEC §5 Tasks, Steps: the checklist in the notes, opened right under the row. -->
    <div v-if="count && !progress" class="flex flex-col gap-1 pl-11">
      <button
        type="button"
        class="flex min-h-11 items-center gap-1.5 self-start text-sm"
        :class="count.done === count.total ? 'text-done' : 'text-muted'"
        :aria-expanded="stepsOpen"
        :aria-label="`${m.steps.showFor(task.title)}: ${m.steps.count(count.done, count.total)}`"
        data-testid="task-steps"
        @click="toggleSteps"
      >
        <AppIcon name="checklist" />{{ m.steps.count(count.done, count.total) }}<AppIcon :name="stepsOpen ? 'chevronUp' : 'chevronDown'" />
      </button>
      <template v-if="stepsOpen">
        <ul class="flex flex-col">
          <li v-for="st in steps" :key="st.index" class="flex items-center gap-2" data-testid="task-step">
            <CheckCircle :on="st.done" role="checkbox" :label="m.steps.step(st.text)" @click="emit('steps', (notes) => setStepDone(notes, st.index, !st.done))" />
            <span class="min-w-0 text-sm [overflow-wrap:anywhere]" :class="st.done ? 'text-muted line-through' : ''">{{ st.text }}</span>
          </li>
        </ul>
        <form class="flex gap-2" @submit.prevent="addOne">
          <!-- eslint-disable-next-line vue/no-restricted-html-elements -- a quick-add box for the next step -->
          <input v-model="newStep" maxlength="500" :aria-label="m.steps.add" :placeholder="m.steps.add" class="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm text-ink" data-testid="task-add-step">
        </form>
      </template>
      <!-- SPEC §5 Tasks, Sub-tasks, Break it down: only with no sub-tasks and a checklist in the notes. -->
      <button v-if="!task.parent_id" type="button" :class="[rowAction, 'self-start']" data-testid="task-break-down" @click="emit('breakdown')">{{ m.breakDown }}</button>
    </div>
    <!-- SPEC §5 Tasks, Break it down: the routine made from this task. -->
    <p v-if="routine" class="flex flex-wrap items-center gap-x-2 pl-11 text-sm text-muted" data-testid="task-routine">
      {{ m.routineLine(routine.title) }}
      <RouterLink :to="linkTo({ kind: 'routine', id: routine.id })" class="min-h-11 content-center text-accent underline underline-offset-4">{{ m.openRoutine }}</RouterLink>
    </p>
    <p v-if="carried === 1" class="text-sm text-muted">{{ m.carriedOnce }}</p>
    <template v-else-if="needsDecision(task, today)">
      <p class="text-sm text-muted">{{ m.carriedMany(carried) }}</p>
      <!-- SPEC §5 Tasks: easy ways out, one tap each, with Undo. -->
      <div class="flex flex-wrap gap-2">
        <button type="button" :class="rowAction" data-testid="task-tomorrow" @click="emit('tomorrow')">{{ m.moveTomorrow }}</button>
        <button type="button" :class="rowAction" data-testid="task-undated" @click="emit('undated')">{{ m.moveUndated }}</button>
        <button v-if="!task.parent_id" type="button" :class="rowAction" @click="emit('cancel')">{{ m.cancel }}</button>
      </div>
    </template>
  </li>
</template>

<script setup lang="ts">
// One task (SPEC §5 Tasks): cross off, priority dot, carry-over colour, the title opens the editor, the trash can
// deletes (SPEC §2 Rows look alike); after two carry-overs, Tomorrow, Undated, Cancel task and Break it down. Its steps
// (the checklist in its notes) open under it, and a routine made from it links to it (SPEC §5 Tasks).
import { computed, ref, watch } from 'vue'
import type { RoutineRow, TaskRow } from '@/sync/types'
import { RouterLink } from 'vue-router'
import { linkTo } from '@/router/links'
import { addStep, setStepDone, stepsIn } from '@/tasks/steps'
import { readJson, writeJson } from '@/ui/storage'
import { carryOverCount, needsDecision, priorityKey } from '@/tasks/rules'
import { messages } from '@/messages'
import { priorityDot, rowAction } from '@/ui/styles'
import CheckCircle from '@/components/CheckCircle.vue'
import AppIcon from '@/components/AppIcon.vue'
import { timeLabel } from '@/ui/dates'
import RowDelete from '@/components/RowDelete.vue'

const props = defineProps<{ task: TaskRow; today: string; routine?: RoutineRow | null; progress?: { done: number; total: number } | null; parentTitle?: string | null }>()
const emit = defineEmits<{ toggle: []; edit: []; delete: []; cancel: []; tomorrow: []; undated: []; steps: [change: (notes: string) => string]; breakdown: [] }>()
const m = messages.tasks

const carried = computed(() => carryOverCount(props.task, props.today))
const done = computed(() => props.task.status === 'done')
// SPEC §5 Celebrations: the check mark draws itself in when I cross a task off.
const justDone = ref(false)
watch(done, (now, before) => {
  justDone.value = now && !before
})
const priority = computed(() => priorityKey(props.task.priority))

const steps = computed(() => stepsIn(props.task.notes))
const count = computed(() => (steps.value.length ? { done: steps.value.filter((x) => x.done).length, total: steps.value.length } : null))
// Open or folded is remembered per task on this device.
const OPEN_KEY = 'my-brain:task-steps-open'
const stepsOpen = ref((readJson<string[]>(OPEN_KEY) ?? []).includes(props.task.id))
function toggleSteps() {
  stepsOpen.value = !stepsOpen.value
  const others = (readJson<string[]>(OPEN_KEY) ?? []).filter((id) => id !== props.task.id)
  writeJson(OPEN_KEY, stepsOpen.value ? [...others, props.task.id].slice(-100) : others)
}
const newStep = ref('')
function addOne() {
  const text = newStep.value.trim()
  if (!text) return
  newStep.value = ''
  emit('steps', (notes) => addStep(notes, text))
}
const dot = priorityDot
</script>
