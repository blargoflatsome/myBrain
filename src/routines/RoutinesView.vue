<template>
  <main class="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 pt-8 md:px-8 pb-28">
    <PageHeading :heading="m.heading" :intro="m.intro">
      <NewButton :label="m.add" data-testid="new-routine" @click="startNew" />
    </PageHeading>
    <p v-if="!routines.length" class="text-muted">{{ m.empty }}</p>

    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView" />
    <TagSections :sections="sections" :level="2" :folded="folded" @fold="toggleFold">
      <template #default="{ section }">
        <ul class="flex flex-col gap-3">
          <li v-for="row in section.items" :key="row.routine.id" class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" :data-testid="`routine-${row.routine.id}`">
            <div class="-mr-2 flex items-start gap-1">
              <button type="button" class="min-w-0 flex-1 text-left" @click="edit(row.routine)">
                <!-- Grouped, each routine sits under its tag's heading, one level down. -->
                <component :is="tagView.grouped ? 'h3' : 'h2'" class="text-lg font-semibold break-words">{{ row.routine.title }}</component>
                <p class="text-sm text-muted" data-testid="routine-status">{{ routineStatusText(row) }}</p>
              </button>
              <RowDelete :label="m.deleteLabel(row.routine.title)" @click="askDelete(row.routine)" />
            </div>
            <!-- SPEC §5 Tasks, Break it down: the task this routine was made from, linked both ways. -->
            <p v-if="taskOf(row.routine)" class="-mt-2 flex flex-wrap items-center gap-x-2 text-sm text-muted" data-testid="routine-task">
              {{ m.fromTask(taskOf(row.routine)!.title) }}
              <RouterLink :to="linkTo({ kind: 'task', id: taskOf(row.routine)!.id })" class="min-h-11 content-center text-accent underline underline-offset-4">{{ m.openTask }}</RouterLink>
            </p>
            <!-- Finished today and its task still open: offer to cross the task off too (ignoring it leaves it open). -->
            <UndoLine v-for="l in undoable.ownLines(row.routine.id)" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
            <div v-if="row.doneToday && taskOf(row.routine)?.status === 'open'" class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-bg p-3" data-testid="routine-cross-off">
              <p class="text-sm">{{ m.crossOffToo(taskOf(row.routine)!.title) }}</p>
              <button type="button" :class="rowAction" @click="crossOff(row.routine)">{{ m.crossItOff }}</button>
            </div>

            <RouterLink
              v-if="routineButton(row)"
              :to="`/routines/${row.routine.id}/run`"
              class="flex items-center justify-center" :class="primaryButton"
            >
              {{ routineButton(row) }}
            </RouterLink>

            <button
              type="button"
              class="self-start text-left text-sm text-muted underline"
              :aria-expanded="expanded === row.routine.id"
              data-testid="routine-stats"
              @click="expanded = expanded === row.routine.id ? null : row.routine.id"
            >
              {{
                row.anytime
                  ? m.finishedTimes(row.stats.completed)
                  : row.stats.possible
                    ? m.stats(row.stats.completed, row.stats.possible, percent(row.stats.completed, row.stats.possible))
                    : m.noHistory
              }}
            </button>
            <div v-if="expanded === row.routine.id && row.stats.steps.length" class="flex flex-col gap-1">
              <h3 class="text-sm font-semibold">{{ m.stepStatsHeading }}</h3>
              <ul class="flex flex-col gap-1 text-sm">
                <li v-for="s in row.stats.steps" :key="s.step.id" class="flex justify-between gap-3" data-testid="step-stat">
                  <span>{{ habitOf(s.step, habits)?.title ?? s.step.title }}</span>
                  <span class="text-muted">{{ m.stepStat(s.completed, s.possible, s.skipped) }}</span>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </template>
    </TagSections>

    <RoutineEditor :routine="editing" :steps="editingSteps" :is-new="isNew" @save="save" @delete="remove" @close="closeEditor" />
    <!-- SPEC §2 Confirm before impact: a routine goes with its history, so the row's trash can asks first. -->
    <ConfirmDialog
      ref="confirmDialog"
      :heading="m.confirmDelete.heading"
      :body="m.confirmDelete.body(deleting?.title ?? '')"
      :confirm-label="m.confirmDelete.confirm"
      :keep-label="m.confirmDelete.keep"
      @confirm="deleting && remove(deleting)"
    />
  </main>
</template>

<script setup lang="ts">
import { useOpenLinked } from '@/router/links'
// SPEC §5 Routines: the list of routines, today's progress, and completion stats.
import { readRows, useRows } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import RoutineEditor from '@/routines/components/RoutineEditor.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { activeSteps, habitOf, percent, routineStats } from '@/routines/rules'
import { routineButton, routineStatusText, routineToday, scheduledFirst } from '@/routines/listing'
import { messages } from '@/messages'
import type { RoutineRow } from '@/sync/types'
import { primaryButton, rowAction } from '@/ui/styles'
import { linkTo } from '@/router/links'
import { useRoute, useRouter } from 'vue-router'
import type { RoutineStepRow, TaskRow } from '@/sync/types'
import { openSteps } from '@/tasks/steps'
import { toggleDone } from '@/tasks/rules'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import RowDelete from '@/components/RowDelete.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'

const brain = useBrainStore()
const m = messages.routines
const { today } = useToday()

const routines = useRows('routines')
const steps = useRows('routine_steps')
const runs = useRows('routine_runs')
const logs = useRows('routine_step_logs')

const habits = useRows('habits')
const habitLogs = useRows('habit_logs')

const rows = computed(() =>
  scheduledFirst(routines.value.map((r) => {
    const day = routineToday(r, { steps: steps.value, runs: runs.value, logs: logs.value, habits: habits.value, habitLogs: habitLogs.value }, today.value)
    return { ...day, stats: routineStats(r, steps.value, runs.value, logs.value, today.value, habits.value) }
  })),
)
// SPEC §5 Routines, Tags: Show only and Group by tag; each section keeps the usual order.
const { choices: tagChoices, view: tagView, setView: setTagView, sections, folded, toggleFold } = useTagList('routines', 'routine', rows, (r) => r.routine.id)

const expanded = ref<string | null>(null)
const editing = ref<RoutineRow | null>(null)
const isNew = ref(false)
// Break it down hands its steps over before the routine exists; otherwise they're the routine's own.
const draftSteps = ref<RoutineStepRow[] | null>(null)
const editingSteps = computed(() => draftSteps.value ?? (editing.value ? activeSteps(steps.value, editing.value.id) : []))

function startNew() {
  isNew.value = true
  editing.value = brain.newRoutine()
}
function edit(r: RoutineRow) {
  isNew.value = false
  editing.value = r
}
// Opened from a link (search): open its editor.
useOpenLinked('routine', routines, edit)
async function save(r: RoutineRow, s: { id?: string; title: string; habitId?: string | null }[], tags: string[]) {
  await brain.saveRoutine(r, s, tags)
  await closeEditor()
}
async function closeEditor() {
  editing.value = null
  draftSteps.value = null
  if (route.query.breakdown) await router.replace({ query: {} })
}

// ---------- Break it down (SPEC §5 Tasks) ----------
const route = useRoute()
const router = useRouter()
const tasks = useRows('tasks')
const taskOf = (r: RoutineRow): TaskRow | null => (r.task_id ? (tasks.value.find((t) => t.id === r.task_id) ?? null) : null)
// A run-anytime routine with the task's title, its steps from the task's open steps; nothing is made until Save.
// A task that already has its routine opens that one rather than a second: looked up on the device itself, since the
// routines list on screen may not have loaded yet.
let opening = false
watch(
  [() => route.query.breakdown, () => tasks.value.length],
  async ([id]) => {
    if (typeof id !== 'string' || editing.value || opening) return
    const task = tasks.value.find((t) => t.id === id)
    if (!task) return
    opening = true
    const existing = (await readRows('routines')).find((r) => r.task_id === id)
    opening = false
    if (route.query.breakdown !== id || editing.value) return
    if (existing) return edit(existing)
    const routine = { ...brain.newRoutine(), title: task.title, task_id: task.id }
    draftSteps.value = openSteps(task.notes).map((title, position) => ({ id: crypto.randomUUID(), routine_id: routine.id, position, title, start_date: routine.start_date, deleted_at: null }))
    isNew.value = true
    editing.value = routine
  },
  { immediate: true },
)
const undoable = useUndoInPlace()
async function crossOff(r: RoutineRow) {
  const task = taskOf(r)
  if (!task) return
  await brain.saveTask(toggleDone(task))
  undoable.offer(messages.undo.crossedOff(task.title), () => brain.saveTask(task), { list: r.id })
}
async function remove(r: RoutineRow) {
  await brain.deleteRoutine(r.id)
  confirmDialog.value?.close()
  if (editing.value?.id === r.id) editing.value = null
  deleting.value = null
}
const deleting = ref<RoutineRow | null>(null)
const confirmDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
function askDelete(r: RoutineRow) {
  deleting.value = r
  confirmDialog.value?.open()
}
</script>
