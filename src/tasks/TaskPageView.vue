<template>
  <AppPage>
    <RouterLink :to="{ name: 'tasks' }" :class="backLink" data-testid="task-back">‹ {{ m.back }}</RouterLink>
    <p v-if="task === null" class="text-muted" role="status">{{ m.notFound }}</p>
    <template v-else-if="task">
      <PageHeading :heading="task.title">
        <AppButton kind="small" data-testid="task-edit" @click="editing = task">{{ m.edit }}</AppButton>
      </PageHeading>
      <p class="flex flex-wrap items-center gap-x-3 text-sm text-muted">
        <span v-if="task.due_date" data-testid="task-page-date">{{ dayLabel(task.due_date) }}</span>
        <TaskDeadline :task="task" :today="today" />
        <span v-if="progress" data-testid="task-page-count">{{ messages.tasks.steps.count(progress.done, progress.total) }}</span>
        <span v-if="task.status !== 'open'" data-testid="task-page-status">{{ task.status === 'done' ? messages.calendar.view.done : messages.calendar.view.cancelled }}</span>
      </p>
      <RichNotes :value="task.notes" class="text-sm" />

      <section class="flex flex-col gap-3" aria-labelledby="steps-heading">
        <h2 id="steps-heading" class="text-xl font-bold">{{ m.stepsHeading }}</h2>
        <p v-if="!steps.length" class="text-muted">{{ m.stepsNone }}</p>
        <p v-if="open.length > 1" class="text-xs text-muted">{{ m.dragHint }}</p>
        <ol ref="openList" class="flex flex-col gap-2" data-testid="open-steps">
          <li v-for="(s, i) in open" :key="s.id" class="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-surface p-1.5" data-testid="step-row">
            <DragHandle
              :aria-label="m.drag(s.title)"
              :data-handle="s.id"
              :aria-expanded="moving === s.id"
              @keydown="moveByKey($event, i)"
              @click="moving = moving === s.id ? null : s.id"
            />
            <CheckCircle :on="false" :label="messages.tasks.crossOff(s.title)" :data-step-toggle="s.id" data-testid="step-toggle" @click="toggleStep(s)" />
            <RouterLink :to="{ name: 'subtask', params: { id: s.id } }" class="flex min-h-11 min-w-0 flex-1 items-center pl-1.5 text-base [overflow-wrap:anywhere]" :aria-label="m.openLabel(s.title)" data-testid="step-title">{{ s.title }}</RouterLink>
            <span v-if="isBlocked(s)" class="text-xs text-muted" data-testid="step-blocked">{{ messages.tasks.blocked.badge }}</span>
            <RowDelete :label="m.deleteLabel(s.title)" @click="askDeleteStep(s)" />
            <div v-if="moving === s.id" class="flex w-full gap-2 pl-12" role="group" :aria-label="m.moveGroup(s.title)">
              <AppButton kind="small" class="flex-1" :disabled="i === 0" :data-move="s.id" :data-step="-1" @click="moveByButton(i, -1)">↑ {{ messages.moveUp }}</AppButton>
              <AppButton kind="small" class="flex-1" :disabled="i === open.length - 1" :data-move="s.id" :data-step="1" @click="moveByButton(i, 1)">↓ {{ messages.moveDown }}</AppButton>
            </div>
          </li>
        </ol>
        <!-- Completed steps are crossed out at the bottom, in the order they were completed. -->
        <ul v-if="done.length" class="flex flex-col gap-2" data-testid="done-steps">
          <li v-for="s in done" :key="s.id" class="flex items-center gap-1.5 rounded-2xl border border-line bg-surface p-1.5" data-testid="step-row">
            <CheckCircle on :label="messages.tasks.uncross(s.title)" :data-step-toggle="s.id" data-testid="step-toggle" @click="toggleStep(s)" />
            <RouterLink :to="{ name: 'subtask', params: { id: s.id } }" class="flex min-h-11 min-w-0 flex-1 items-center pl-1.5 text-base text-muted line-through [overflow-wrap:anywhere]" :aria-label="m.openLabel(s.title)" data-testid="step-title">{{ s.title }}</RouterLink>
            <RowDelete :label="m.deleteLabel(s.title)" @click="askDeleteStep(s)" />
          </li>
        </ul>

        <form v-if="task.status === 'open'" class="flex flex-col gap-1" novalidate @submit.prevent="addOne">
          <label for="add-step" class="text-sm text-muted">{{ m.addLabel }}</label>
          <div class="flex gap-2">
            <TextInput id="add-step" v-model="newStep" class="min-w-0 flex-1" maxlength="500" :disabled="full" :aria-describedby="full || problem ? 'add-step-note' : undefined" data-testid="add-step" />
            <AppButton kind="primary" type="submit" :disabled="full" data-testid="add-step-button">{{ m.addButton }}</AppButton>
          </div>
          <p v-if="full || problem" id="add-step-note" class="text-sm text-muted" data-testid="add-step-note">{{ problem || m.full }}</p>
        </form>
      </section>

      <!-- SPEC §5 Tasks, Sub-tasks: finishing the last step never completes the task; it asks. -->
      <p v-if="task.status === 'open' && allDone" class="rounded-xl bg-surface p-3" role="status" data-testid="all-steps-done">{{ m.allDone }}</p>
      <div class="flex flex-wrap gap-2">
        <AppButton v-if="task.status === 'open'" kind="primary" data-testid="task-complete" @click="complete">{{ m.completeTask }}</AppButton>
        <AppButton v-else-if="task.status === 'done'" kind="secondary" data-testid="task-reopen" @click="brain.toggleTask(task)">{{ m.reopenTask }}</AppButton>
      </div>
      <div v-if="task.status === 'open'" class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <TaskBlocked links :task="task" @block="blockDialog?.open(task)" @unblock="brain.unblockTask(task.id)" />
      </div>
    </template>

    <TaskEditor :task="editing" @save="save" @delete="(t) => confirmDelete?.open(t)" @close="editing = null" @breakdown="(id) => confirmBreak?.ask(id)" />
    <ConfirmTaskDelete ref="confirmDelete" @confirm="removeTask" />
    <ConfirmTaskDelete ref="confirmStep" @confirm="(id) => brain.deleteStep(id)" />
    <ConfirmCompleteParent ref="confirmComplete" @confirm="(t) => brain.toggleTask(t)" />
    <ConfirmBreakDown ref="confirmBreak" />
    <BlockDialog ref="blockDialog" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Sub-tasks: a Parent Task's page: its steps by title, in my order (drag, or Move up / Move down),
// completed ones crossed out at the bottom, each with a check circle to cross it off or back on (a step crossed back
// on reopens its done Parent Task, like Mark Incomplete), Add a step, and the task's own Edit, Complete and Delete.
import AppPage from '@/components/AppPage.vue'
import DragHandle from '@/components/DragHandle.vue'
import TextInput from '@/components/TextInput.vue'
import AppButton from '@/components/AppButton.vue'
import CheckCircle from '@/components/CheckCircle.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PageHeading from '@/components/PageHeading.vue'
import RichNotes from '@/components/RichNotes.vue'
import RowDelete from '@/components/RowDelete.vue'
import TaskEditor from '@/tasks/components/TaskEditor.vue'
import TaskDeadline from '@/tasks/components/TaskDeadline.vue'
import ConfirmTaskDelete from '@/tasks/components/ConfirmTaskDelete.vue'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import BlockDialog from '@/tasks/components/BlockDialog.vue'
import TaskBlocked from '@/tasks/components/TaskBlocked.vue'
import { isBlocked } from '@/tasks/rules'
import ConfirmBreakDown from '@/tasks/components/ConfirmBreakDown.vue'
import { arrowStep, useDragSort } from '@/composables/useDragSort'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { useRow, useRows } from '@/sync/useRows'
import type { TaskRow } from '@/sync/types'
import { allStepsDone, hasRoomForStep, openSubtasks, stepProgress, subtasksOf } from '@/tasks/subtasks'
import { messages } from '@/messages'
import { dayLabel } from '@/ui/dates'

const m = messages.tasks.subtasks
const brain = useBrainStore()
const { today } = useToday()
const route = useRoute()
const router = useRouter()
const backLink = 'flex min-h-11 items-center self-start text-sm text-accent-foreground underline underline-offset-4'

const task = useRow('tasks', () => String(route.params.id))
const all = useRows('tasks')
// A step has a page of its own, not this one.
watch(task, (t) => {
  if (t?.parent_id) void router.replace({ name: 'subtask', params: { id: t.id } })
}, { immediate: true })

const steps = computed(() => (task.value ? subtasksOf(task.value.id, all.value) : []))
const open = computed(() => (task.value ? openSubtasks(task.value.id, all.value) : []))
const done = computed(() => steps.value.filter((s) => s.status === 'done'))
const progress = computed(() => (task.value ? stepProgress(task.value.id, all.value) : null))
const allDone = computed(() => !!task.value && allStepsDone(task.value.id, all.value))
const full = computed(() => !!task.value && !hasRoomForStep(task.value.id, all.value))

// ---------- Ticking a step off or back on ----------
// The row moves between the open and done lists, so its circle is a new button: focus follows it there. Only once it's in
// the list it's going to: an earlier change can redraw the page first (the last press's save coming back).
const refocus = ref<{ id: string; toDone: boolean } | null>(null)
function toggleStep(s: TaskRow) {
  refocus.value = { id: s.id, toDone: s.status !== 'done' }
  void brain.toggleTask(s)
}
watch([open, done], () => {
  const to = refocus.value
  if (!to || !(to.toDone ? done : open).value.some((s) => s.id === to.id)) return
  document.querySelector<HTMLButtonElement>(`[data-step-toggle="${to.id}"]`)?.focus()
  refocus.value = null
}, { flush: 'post' })

// ---------- Add a step ----------
const newStep = ref('')
const problem = ref('')
async function addOne() {
  if (!task.value) return
  problem.value = ''
  const text = newStep.value
  const answer = await brain.addStep(task.value.id, text)
  if (answer === 'full') problem.value = m.full
  else if (answer === 'gone') problem.value = m.gone
  else if (answer !== 'empty') newStep.value = ''
}

// ---------- Sorting: drag the handle, or Move up / Move down ----------
const openList = ref<HTMLOListElement | null>(null)
const reorder = (from: number, to: number) => (task.value ? brain.moveStep(task.value.id, from, to) : undefined)
useDragSort(openList, reorder)
const moving = ref<string | null>(null)
async function moveByButton(i: number, step: -1 | 1) {
  const id = open.value[i]?.id
  await reorder(i, i + step)
  await nextTick()
  const next = openList.value?.querySelector<HTMLButtonElement>(`[data-move="${id}"][data-step="${step}"]`)
  if (next && !next.disabled) next.focus()
  else openList.value?.querySelector<HTMLButtonElement>(`[data-move="${id}"][data-step="${-step}"]`)?.focus()
}
async function moveByKey(event: KeyboardEvent, i: number) {
  const step = arrowStep(event)
  if (!step) return
  event.preventDefault()
  const id = open.value[i]?.id
  await reorder(i, i + step)
  await nextTick()
  openList.value?.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)?.focus()
}

// ---------- The task itself ----------
const editing = ref<TaskRow | null>(null)
async function save(t: TaskRow, tags: string[], steps: string[]) {
  await brain.saveTask(t, tags)
  await brain.addSteps(t.id, steps)
  editing.value = null
}
const confirmDelete = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
const confirmStep = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
const confirmBreak = ref<InstanceType<typeof ConfirmBreakDown> | null>(null)
const blockDialog = ref<InstanceType<typeof BlockDialog> | null>(null)
const askDeleteStep = (s: TaskRow) => confirmStep.value?.open(s)
const complete = () => task.value && confirmComplete.value?.ask(task.value, () => brain.toggleTask(task.value!))
async function removeTask(id: string) {
  await brain.deleteTask(id)
  await router.replace({ name: 'tasks' })
}
</script>
