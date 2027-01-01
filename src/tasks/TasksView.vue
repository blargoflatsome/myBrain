<template>
  <AppPage>
    <PageHeading :heading="m.heading" intro-test-id="tasks-intro">
      <NewButton :label="m.newTask" data-testid="new-task" @click="startNew" />
    </PageHeading>
    <div v-if="columns === 1" class="flex gap-2 rounded-2xl bg-surface p-1" role="tablist">
      <AppButton
        kind="tab"
        role="tab"
        :aria-selected="view === 'day'"
        :on="view === 'day'"
        @click="view = 'day'"
      >
        {{ m.todayHeading }}
      </AppButton>
      <AppButton
        kind="tab"
        role="tab"
        :aria-selected="view === 'undated'"
        :on="view === 'undated'"
        @click="view = 'undated'"
      >
        {{ m.undatedHeading }}
      </AppButton>
      <!-- SPEC §5 Tasks, Blocked: only while something is blocked, or I'm still on it (its Undo line lives there). -->
      <AppButton
        v-if="blocked.length || view === 'blocked'"
        kind="tab"
        role="tab"
        :aria-selected="view === 'blocked'"
        :on="view === 'blocked'"
        data-testid="blocked-tab"
        @click="view = 'blocked'"
      >
        {{ m.blocked.tab }}
      </AppButton>
    </div>
    <TaskList v-if="columns === 1" v-model:day="day" :view="view" @edit="edit" @delete="askDelete" @breakdown="(id) => confirmBreak?.ask(id)" />
    <!-- SPEC §2 Columns: my day, then Undated; Blocked is a third column where it fits, else a tab beside Undated. -->
    <div v-else :class="[rowColumns[blockedBeside ? 3 : 2], blockedBeside ? 'gap-6' : 'gap-8']">
      <TaskList v-model:day="day" beside view="day" @edit="edit" @delete="askDelete" @breakdown="(id) => confirmBreak?.ask(id)" />
      <TaskList v-model:day="day" beside :view="view === 'blocked' && !blockedBeside ? 'blocked' : 'undated'" @edit="edit" @delete="askDelete" @breakdown="(id) => confirmBreak?.ask(id)">
        <template v-if="!blockedBeside && (blocked.length || view === 'blocked')" #heading>
          <div class="flex flex-1 gap-2 rounded-2xl bg-surface p-1" role="tablist">
            <AppButton kind="tab" role="tab" :aria-selected="view !== 'blocked'" :on="view !== 'blocked'" @click="view = 'undated'">{{ m.undatedHeading }}</AppButton>
            <AppButton kind="tab" role="tab" :aria-selected="view === 'blocked'" :on="view === 'blocked'" data-testid="blocked-tab" @click="view = 'blocked'">{{ m.blocked.tab }}</AppButton>
          </div>
        </template>
      </TaskList>
      <TaskList v-if="blockedBeside" v-model:day="day" beside view="blocked" @edit="edit" @delete="askDelete" @breakdown="(id) => confirmBreak?.ask(id)" />
    </div>

    <TaskEditor :task="editing" :is-new="isNew" @save="saveEdit" @delete="askDelete" @close="editing = null" @breakdown="askBreakDown" />
    <ConfirmTaskDelete ref="confirmDelete" @confirm="remove" />
    <ConfirmBreakDown ref="confirmBreak" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Tasks: daily list (with carry-over), scheduling for other days, the Undated list and the Blocked tab.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { useRows } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import TaskList from '@/tasks/components/TaskList.vue'
import TaskEditor from '@/tasks/components/TaskEditor.vue'
import ConfirmTaskDelete from '@/tasks/components/ConfirmTaskDelete.vue'
import ConfirmBreakDown from '@/tasks/components/ConfirmBreakDown.vue'
import { subtaskCount } from '@/tasks/subtasks'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { blockedTasks, deadlineNear, isBlocked } from '@/tasks/rules'
import { useRouter } from 'vue-router'
import { messages } from '@/messages'
import type { TaskRow } from '@/sync/types'
import { blankTask } from '@/tasks/actions'
import { rowColumns, useColumns } from '@/ui/pageWidth'

const brain = useBrainStore()
const router = useRouter()
const m = messages.tasks
const { today } = useToday()

const view = ref<'day' | 'undated' | 'blocked'>('day')
const day = ref(today.value)
// When midnight passes while the app is open on today, follow it to the new day.
watch(today, (next, prev) => {
  if (day.value === prev) day.value = next
})

const all = useRows('tasks')
const blocked = computed(() => blockedTasks(all.value))
const columns = useColumns()
// A third column holds Blocked once something is; it stays until I leave, because its Undo lines live there.
const anyBlocked = ref(false)
watch(() => blocked.value.length, (n) => { if (n) anyBlocked.value = true }, { immediate: true })
const blockedBeside = computed(() => columns.value === 3 && anyBlocked.value)

const editing = ref<TaskRow | null>(null)
const isNew = ref(false)
function edit(t: TaskRow) {
  // SPEC §5 Tasks, Sub-tasks: a sub-task and a Parent Task open their own pages; any other task its editor.
  if (t.parent_id) return void router.push({ name: 'subtask', params: { id: t.id } })
  if (subtaskCount(t.id, all.value) > 0) return void router.push({ name: 'task', params: { id: t.id } })
  isNew.value = false
  editing.value = t
}
// SPEC §2 Adding looks alike: + New task opens the editor for the day (or Undated) I'm looking at.
function startNew() {
  isNew.value = true
  editing.value = blankTask(columns.value === 1 && view.value !== 'day' ? null : day.value < today.value ? today.value : day.value)
}
// Opened from a link (search or the calendar): show its day and open its editor.
useOpenLinked('task', all, (task) => {
  if (isBlocked(task)) view.value = 'blocked'
  else if (task.status === 'open' && deadlineNear(task, today.value)) {
    view.value = 'day'
    day.value = today.value
  } else if (task.due_date) {
    view.value = 'day'
    day.value = task.due_date < today.value && task.status === 'open' ? today.value : task.due_date
  } else view.value = 'undated'
  edit(task)
})
let saving: Promise<void> = Promise.resolve()
function saveEdit(t: TaskRow, tags: string[], steps: string[]) {
  saving = (async () => {
    const saved = isNew.value ? await brain.addTask({ ...t, source: 'manual', tags }) : await brain.saveTask(t, tags)
    if (saved && steps.length) await brain.addSteps(saved.id, steps)
    editing.value = null
  })()
  return saving
}
const confirmBreak = ref<InstanceType<typeof ConfirmBreakDown> | null>(null)
// The editor saves first (a checklist just written counts), then Break it down asks.
async function askBreakDown(id: string) {
  await saving
  await confirmBreak.value?.ask(id)
}
// SPEC §2 Confirm before impact: a task asks first (no Undo line).
const confirmDelete = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
const askDelete = (t: TaskRow) => confirmDelete.value?.open(t)
async function remove(id: string) {
  await brain.deleteTask(id)
  if (editing.value?.id === id) editing.value = null
}
</script>
