<template>
  <AppPage>
    <PageHeading :heading="m.heading" :intro="m.intro">
      <NewButton :label="m.add" data-testid="new-routine" @click="startNew" />
    </PageHeading>
    <p v-if="!routines.length" class="text-muted">{{ m.empty }}</p>

    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView" />
    <TagSections :sections="sections" :level="2" :folded="folded" @fold="toggleFold">
      <template #default="{ section }">
        <ul :class="twoColumns ? 'grid grid-cols-2 items-start gap-3' : 'flex flex-col gap-3'">
          <li v-for="row in section.items" :key="row.routine.id" class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" :data-testid="`routine-${row.routine.id}`">
            <div class="-mr-2 flex items-start gap-1">
              <AppButton kind="bare" class="min-w-0 flex-1 text-left" @click="edit(row.routine)">
                <!-- Grouped, each routine sits under its tag's heading, one level down. -->
                <component :is="tagView.grouped ? 'h3' : 'h2'" class="text-lg font-semibold break-words">{{ row.routine.title }}</component>
                <p class="text-sm text-muted" data-testid="routine-status">{{ routineStatusText(row) }}</p>
              </AppButton>
              <RowDelete :label="m.deleteLabel(row.routine.title)" @click="askDelete(row.routine)" />
            </div>
            <AppButton
              v-if="routineButton(row)"
              :to="`/routines/${row.routine.id}/run`"
              kind="primary"
            >
              {{ routineButton(row) }}
            </AppButton>

            <AppButton
              kind="link" class="self-start"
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
            </AppButton>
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
    <!-- jscpd:ignore-start -->
    <ConfirmDialog
      ref="confirmDialog"
      :heading="m.confirmDelete.heading"
      :body="m.confirmDelete.body(deleting?.title ?? '')"
      :confirm-label="m.confirmDelete.confirm"
      :keep-label="m.confirmDelete.keep"
      @confirm="deleting && remove(deleting)"
    />
    <!-- jscpd:ignore-end -->
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Routines: the list of routines, today's progress, and completion stats.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { useRows } from '@/sync/useRows'
import { computed, ref } from 'vue'
import RoutineEditor from '@/routines/components/RoutineEditor.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { activeSteps, habitOf, percent, routineStats } from '@/routines/rules'
import { routineButton, routineStatusText, routineToday, scheduledFirst } from '@/routines/listing'
import { messages } from '@/messages'
import { useTwoColumns } from '@/ui/pageWidth'
import type { RoutineRow } from '@/sync/types'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import RowDelete from '@/components/RowDelete.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'

const brain = useBrainStore()
const twoColumns = useTwoColumns()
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
const editingSteps = computed(() => (editing.value ? activeSteps(steps.value, editing.value.id) : []))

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
  closeEditor()
}
function closeEditor() {
  editing.value = null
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
