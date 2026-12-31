<template>
  <AppPage>
    <PageHeading :heading="m.heading" intro-test-id="tasks-intro">
      <NewButton :label="m.newTask" data-testid="new-task" @click="startNew" />
    </PageHeading>
    <div class="flex gap-2 rounded-2xl bg-surface p-1" role="tablist">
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

    <!-- SPEC §2 Tags on every list: the Tags button sits at the right of the day's (or Undated's) heading. -->
    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView">
      <!-- SPEC §5 Tasks: moving between days works like the Calendar (bordered arrows, Today when elsewhere). -->
      <div v-if="view === 'day'" class="flex items-center gap-1">
        <AppButton kind="iconOutline" :aria-label="m.day.previous" @click="day = addDays(day, -1)">‹</AppButton>
        <AppButton v-if="offset !== 0" kind="small" data-testid="tasks-today" @click="day = today">{{ m.day.today }}</AppButton>
        <AppButton kind="iconOutline" :aria-label="m.day.next" @click="day = addDays(day, 1)">›</AppButton>
        <h2 class="ml-2 text-xl font-bold">{{ dayLabel }}</h2>
      </div>
      <h2 v-else class="text-xl font-bold">{{ view === 'blocked' ? m.blocked.tab : m.undatedHeading }}</h2>
    </TagListBar>

    <!-- SPEC §5 Tasks: one muted line above the list, never a stack of them. -->
    <p class="text-muted" :role="allDoneToday ? 'status' : undefined" data-testid="tasks-line">{{ topLine }}</p>

    <AppButton v-if="doneInList" kind="small" class="self-end" data-testid="clear-done" @click="clearCrossedOff">
      {{ m.clearDone(doneInList) }}
    </AppButton>
    <!-- SPEC §2 Undo in place: Clear crossed-off leaves its Undo where the button was; so does a tag section that's gone. -->
    <UndoLine v-for="l in looseLines" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />

    <TagSections :sections="sections" :folded="folded" @fold="toggleFold">
      <template #default="{ section }">
        <ul class="flex flex-col gap-2">
          <template v-for="e in undoable.placed(section.items, sectionList(section.key))" :key="e.key">
            <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
            <TaskItem v-else :task="e.row" :today="today" :progress="progressOf(e.row)" :parent-title="parentTitleOf(e.row)" v-on="rowEvents(e.row)" />
          </template>
        </ul>
      </template>
    </TagSections>
    <!-- Grouped, crossed-off tasks stay together at the end. -->
    <!-- jscpd:ignore-start -->
    <ul v-if="rest.length" class="flex flex-col gap-2">
      <template v-for="e in undoable.placed(rest, listKey)" :key="e.key">
        <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
        <TaskItem v-else :task="e.row" :today="today" :progress="progressOf(e.row)" :parent-title="parentTitleOf(e.row)" v-on="rowEvents(e.row)" />
      </template>
    </ul>
    <!-- jscpd:ignore-end -->

    <TaskEditor :task="editing" :is-new="isNew" @save="saveEdit" @delete="askDelete" @close="editing = null" @breakdown="askBreakDown" />
    <ConfirmTaskDelete ref="confirmDelete" @confirm="remove" />
    <ConfirmCompleteParent ref="confirmComplete" @confirm="crossOff" />
    <ConfirmBreakDown ref="confirmBreak" />
    <BlockDialog ref="blockDialog" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Tasks: daily list (with carry-over), scheduling for other days, the Undated list and the Blocked tab.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { useRows } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import TaskItem from '@/tasks/components/TaskItem.vue'
import TaskEditor from '@/tasks/components/TaskEditor.vue'
import ConfirmTaskDelete from '@/tasks/components/ConfirmTaskDelete.vue'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import BlockDialog from '@/tasks/components/BlockDialog.vue'
import ConfirmBreakDown from '@/tasks/components/ConfirmBreakDown.vue'
import { parentOf, stepProgress, subtaskCount } from '@/tasks/subtasks'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { addDays, daysBetween } from '@/time/days'
import { blockedTasks, clearDone, clearedForDay, deadlineNear, isBlocked, moveTask, tasksForDay, undatedTasks } from '@/tasks/rules'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'
import { useRouter } from 'vue-router'
import { messages } from '@/messages'
import type { TaskRow } from '@/sync/types'
import { shortDay } from '@/ui/dates'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { blankTask } from '@/tasks/actions'
import { hidesDone } from '@/ui/hideDone'

const brain = useBrainStore()
const router = useRouter()
const m = messages.tasks
const { today, timeZone } = useToday()

const view = ref<'day' | 'undated' | 'blocked'>('day')
const day = ref(today.value)
// When midnight passes while the app is open on today, follow it to the new day.
watch(today, (next, prev) => {
  if (day.value === prev) day.value = next
})

const all = useRows('tasks')
const blocked = computed(() => blockedTasks(all.value))
const list = computed(() => {
  if (view.value === 'blocked') return blocked.value
  return view.value === 'undated' ? undatedTasks(all.value, today.value, timeZone.value) : tasksForDay(all.value, day.value, today.value, timeZone.value)
})

const offset = computed(() => daysBetween(today.value, day.value))
// SPEC §5 Tasks, Hide completed tasks: a past day holds only what was finished then, so it always shows it.
const hidesCompleted = hidesDone('tasks')
const hiding = computed(() => hidesCompleted && !(view.value === 'day' && offset.value < 0))
const listed = computed(() => (hiding.value ? list.value.filter((t) => t.status !== 'done') : list.value))
const dayLabel = computed(() => {
  if (offset.value === 0) return m.day.today
  if (offset.value === 1) return m.day.tomorrow
  if (offset.value === -1) return m.day.yesterday
  return shortDay(day.value)
})

const emptyText = computed(() => {
  if (view.value === 'blocked') return m.blocked.empty
  if (view.value === 'undated') return m.emptyUndated
  if (offset.value < 0) return m.emptyPast
  return offset.value === 0 ? m.emptyToday : m.emptyFuture
})
// Cleared tasks still count: a day whose crossed-off tasks were all cleared is still "all done".
const allDoneToday = computed(
  () =>
    view.value === 'day' &&
    offset.value === 0 &&
    list.value.every((t) => t.status === 'done') &&
    (list.value.length > 0 || clearedForDay(all.value, today.value, timeZone.value).length > 0),
)

// SPEC §5 Tasks: one line above the list: empty or all done, else the past-you line, else the intro.
const topLine = computed(() => {
  if (allDoneToday.value) return m.allDone
  if (!list.value.length) return emptyText.value
  if (!listed.value.length) return m.allHidden(list.value.length)
  if (view.value === 'blocked') return m.blocked.line
  if (view.value === 'day' && offset.value === 0) return m.pastYouToday
  return m.intro
})

// SPEC §2 Tags on every list: Show only and Group by tag, shared by the day lists and Undated. Crossed-off tasks
// aren't grouped (SPEC §5 Tasks).
const { choices: tagChoices, view: tagView, setView: setTagView, sections, rest, folded, toggleFold, sectionOf } = useTagList(
  'tasks', 'task', listed, (t) => t.id, (t) => t.status === 'open',
)
const sectionList = (key: string) => (key === 'all' ? listKey.value : `${listKey.value}:${key}`)

// SPEC §5 Tasks: "Clear crossed-off" hides done tasks from the list; they stay in history and stats.
const doneInList = computed(() => listed.value.filter((t) => t.status === 'done').length)
// SPEC §2 Undo in place: each day and tab keeps its own lines (each tag section is a list of its own).
const undoable = useUndoInPlace()
const listKey = computed(() => (view.value === 'day' ? day.value : view.value))
const looseLines = computed(() => {
  const onScreen = [...sections.value.map((s) => sectionList(s.key)), ...(rest.value.length ? [listKey.value] : [])]
  return [...undoable.ownLines(listKey.value), ...undoable.strayLines(listKey.value, onScreen, listed.value)]
})
/** Where a task is shown right now, so its Undo line takes its place. */
function placeOf(t: TaskRow) {
  const section = sectionOf(t.id)
  if (section) return { row: { id: t.id, in: section.items }, list: sectionList(section.key) }
  return { row: { id: t.id, in: rest.value }, list: listKey.value }
}
async function clearCrossedOff() {
  const before = list.value.filter((t) => t.status === 'done' && !t.cleared_at)
  const at = listKey.value
  for (const t of clearDone(list.value)) await brain.saveTask(t)
  undoable.offer(messages.undo.clearedTasks(before.length), async () => {
    for (const t of before) await brain.saveTask({ ...t, cleared_at: null })
  }, { list: at })
}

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
  editing.value = blankTask(view.value !== 'day' ? null : offset.value < 0 ? today.value : day.value)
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
// SPEC §5 Tasks: a task that keeps slipping moves to tomorrow or Undated in one tap, with Undo.
async function move(t: TaskRow, dueDate: string | null) {
  const place = placeOf(t)
  await brain.saveTask(moveTask(t, dueDate))
  undoable.offer(dueDate ? messages.undo.movedTomorrow(t.title) : messages.undo.movedUndated(t.title), () => brain.saveTask(t), place)
}

// SPEC §5 Tasks, Blocked: one tap, with Undo.
const blockDialog = ref<InstanceType<typeof BlockDialog> | null>(null)
async function unblock(t: TaskRow) {
  const place = placeOf(t)
  undoable.offer(messages.undo.unblocked(t.title), await brain.unblockTask(t.id), place)
}
// Crossed off, it leaves the Blocked tab at once (and every list while completed tasks are hidden), so its Undo stands
// there; otherwise the list keeps it, to tap again.
async function crossOff(t: TaskRow) {
  const place = view.value === 'blocked' || hiding.value ? placeOf(t) : null
  await brain.completeTask(t.id)
  if (place) undoable.offer(messages.undo.completed(t.title), () => brain.reopenTask(t.id), place)
}

// ---------- Sub-tasks and Break it down (SPEC §5 Tasks) ----------
const progressOf = (t: TaskRow) => (t.parent_id ? null : stepProgress(t.id, all.value))
const parentTitleOf = (t: TaskRow) => parentOf(t, all.value)?.title ?? null
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
const confirmBreak = ref<InstanceType<typeof ConfirmBreakDown> | null>(null)
// The editor saves first (a checklist just written counts), then Break it down asks.
async function askBreakDown(id: string) {
  await saving
  await confirmBreak.value?.ask(id)
}
/** What a task row's buttons do. */
function rowEvents(t: TaskRow) {
  return {
    // Crossing a Parent Task off with open steps asks first; crossing it off again puts it back.
    toggle: () => (t.status === 'done' ? brain.toggleTask(t) : confirmComplete.value?.ask(t, () => crossOff(t))),
    edit: () => edit(t),
    delete: () => askDelete(t),
    cancel: () => brain.cancelTaskWithSteps(t),
    tomorrow: () => move(t, addDays(today.value, 1)),
    undated: () => move(t, null),
    breakdown: () => confirmBreak.value?.ask(t.id),
    block: () => blockDialog.value?.open(t),
    unblock: () => unblock(t),
  }
}
// SPEC §2 Confirm before impact: a task asks first (no Undo line).
const confirmDelete = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
const askDelete = (t: TaskRow) => confirmDelete.value?.open(t)
async function remove(id: string) {
  await brain.deleteTask(id)
  if (editing.value?.id === id) editing.value = null
}

</script>
