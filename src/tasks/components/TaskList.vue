<template>
  <div class="flex min-w-0 flex-col gap-6">
    <!-- SPEC §2 Tags on every list: the Tags button sits at the right of the day's (or Undated's) heading. -->
    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView">
      <!-- SPEC §5 Tasks: moving between days works like the Calendar (bordered arrows, Today when elsewhere). -->
      <div v-if="view === 'day'" class="flex items-center gap-1" :class="beside ? 'min-h-13' : ''">
        <AppButton kind="iconOutline" :aria-label="m.day.previous" @click="day = addDays(day, -1)">‹</AppButton>
        <AppButton v-if="offset !== 0" kind="small" data-testid="tasks-today" @click="day = today">{{ m.day.today }}</AppButton>
        <AppButton kind="iconOutline" :aria-label="m.day.next" @click="day = addDays(day, 1)">›</AppButton>
        <h2 class="ml-2 text-xl font-bold">{{ dayLabel }}</h2>
      </div>
      <div v-else class="flex items-center" :class="beside ? 'min-h-13' : ''">
        <slot name="heading">
          <h2 class="text-xl font-bold">{{ view === 'blocked' ? m.blocked.tab : m.undatedHeading }}</h2>
        </slot>
      </div>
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

    <ConfirmCompleteParent ref="confirmComplete" @confirm="crossOff" />
    <BlockDialog ref="blockDialog" />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Tasks: one list of tasks with its heading, Tags button and Undo lines: a day's, Undated or Blocked. The page
// shows one at a time, or two side by side (SPEC §2 Columns).
import AppButton from '@/components/AppButton.vue'
import { useRows } from '@/sync/useRows'
import { computed, ref } from 'vue'
import TaskItem from '@/tasks/components/TaskItem.vue'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import BlockDialog from '@/tasks/components/BlockDialog.vue'
import { parentOf, stepProgress } from '@/tasks/subtasks'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { addDays, daysBetween } from '@/time/days'
import { blockedTasks, clearDone, clearedForDay, moveTask, tasksForDay, undatedTasks } from '@/tasks/rules'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'
import { messages } from '@/messages'
import type { TaskRow } from '@/sync/types'
import { shortDay } from '@/ui/dates'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { hidesDone } from '@/ui/hideDone'

const props = defineProps<{ view: 'day' | 'undated' | 'blocked'; /** Beside another list: their headings are as tall as each other, so the lists line up. */ beside?: boolean }>()
const day = defineModel<string>('day', { required: true })
const emit = defineEmits<{ edit: [task: TaskRow]; delete: [task: TaskRow]; breakdown: [id: string] }>()

const brain = useBrainStore()
const m = messages.tasks
const { today, timeZone } = useToday()

const all = useRows('tasks')
const blocked = computed(() => blockedTasks(all.value))
const list = computed(() => {
  if (props.view === 'blocked') return blocked.value
  return props.view === 'undated' ? undatedTasks(all.value, today.value, timeZone.value) : tasksForDay(all.value, day.value, today.value, timeZone.value)
})

const offset = computed(() => daysBetween(today.value, day.value))
// SPEC §5 Tasks, Hide completed tasks: a past day holds only what was finished then, so it always shows it.
const hidesCompleted = hidesDone('tasks')
const hiding = computed(() => hidesCompleted && !(props.view === 'day' && offset.value < 0))
const listed = computed(() => (hiding.value ? list.value.filter((t) => t.status !== 'done') : list.value))
const dayLabel = computed(() => {
  if (offset.value === 0) return m.day.today
  if (offset.value === 1) return m.day.tomorrow
  if (offset.value === -1) return m.day.yesterday
  return shortDay(day.value)
})

const emptyText = computed(() => {
  if (props.view === 'blocked') return m.blocked.empty
  if (props.view === 'undated') return m.emptyUndated
  if (offset.value < 0) return m.emptyPast
  return offset.value === 0 ? m.emptyToday : m.emptyFuture
})
// Cleared tasks still count: a day whose crossed-off tasks were all cleared is still "all done".
const allDoneToday = computed(
  () =>
    props.view === 'day' &&
    offset.value === 0 &&
    list.value.every((t) => t.status === 'done') &&
    (list.value.length > 0 || clearedForDay(all.value, today.value, timeZone.value).length > 0),
)

// SPEC §5 Tasks: one line above the list: empty or all done, else the past-you line, else the intro.
const topLine = computed(() => {
  if (allDoneToday.value) return m.allDone
  if (!list.value.length) return emptyText.value
  if (!listed.value.length) return m.allHidden(list.value.length)
  if (props.view === 'blocked') return m.blocked.line
  if (props.view === 'day' && offset.value === 0) return m.pastYouToday
  return m.intro
})

// SPEC §2 Tags on every list: Show only and Group by tag, shared by the day lists and Undated. Crossed-off tasks
// aren't grouped (SPEC §5 Tasks).
const { choices: tagChoices, view: tagView, setView: setTagView, sections, rest, folded, toggleFold, sectionOf } = useTagList(
  // Beside another list, each remembers its own tags.
  props.beside && props.view !== 'day' ? `tasks-${props.view}` : 'tasks', 'task', listed, (t) => t.id, (t) => t.status === 'open',
)
const sectionList = (key: string) => (key === 'all' ? listKey.value : `${listKey.value}:${key}`)

// SPEC §5 Tasks: "Clear crossed-off" hides done tasks from the list; they stay in history and stats.
const doneInList = computed(() => listed.value.filter((t) => t.status === 'done').length)
// SPEC §2 Undo in place: each day and tab keeps its own lines (each tag section is a list of its own).
const undoable = useUndoInPlace()
const listKey = computed(() => (props.view === 'day' ? day.value : props.view))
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
  const place = props.view === 'blocked' || hiding.value ? placeOf(t) : null
  await brain.completeTask(t.id)
  if (place) undoable.offer(messages.undo.completed(t.title), () => brain.reopenTask(t.id), place)
}

// ---------- Sub-tasks and Break it down (SPEC §5 Tasks) ----------
const progressOf = (t: TaskRow) => (t.parent_id ? null : stepProgress(t.id, all.value))
const parentTitleOf = (t: TaskRow) => parentOf(t, all.value)?.title ?? null
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
/** What a task row's buttons do. */
function rowEvents(t: TaskRow) {
  return {
    // Crossing a Parent Task off with open steps asks first; crossing it off again puts it back.
    toggle: () => (t.status === 'done' ? brain.toggleTask(t) : confirmComplete.value?.ask(t, () => crossOff(t))),
    edit: () => emit('edit', t),
    delete: () => emit('delete', t),
    cancel: () => brain.cancelTaskWithSteps(t),
    tomorrow: () => move(t, addDays(today.value, 1)),
    undated: () => move(t, null),
    breakdown: () => emit('breakdown', t.id),
    block: () => blockDialog.value?.open(t),
    unblock: () => unblock(t),
  }
}
</script>
