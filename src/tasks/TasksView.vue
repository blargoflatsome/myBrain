<template>
  <main class="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 pt-8 md:px-8 pb-28">
    <PageHeading :heading="m.heading" intro-test-id="tasks-intro">
      <NewButton :label="m.newTask" data-testid="new-task" @click="startNew" />
    </PageHeading>
    <div class="flex gap-2 rounded-2xl bg-surface p-1" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="view === 'day'"
        :class="[tab, view === 'day' ? tabOn : 'text-muted']"
        @click="view = 'day'"
      >
        {{ m.todayHeading }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="view === 'undated'"
        :class="[tab, view === 'undated' ? tabOn : 'text-muted']"
        @click="view = 'undated'"
      >
        {{ m.undatedHeading }}
      </button>
    </div>

    <!-- SPEC §2 Tags on every list: the Tags button sits at the right of the day's (or Undated's) heading. -->
    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView">
      <!-- SPEC §5 Tasks: moving between days works like the Calendar (bordered arrows, Today when elsewhere). -->
      <div v-if="view === 'day'" class="flex items-center gap-1">
        <button type="button" :class="dayArrow" :aria-label="m.day.previous" @click="day = addDays(day, -1)">‹</button>
        <button v-if="offset !== 0" type="button" :class="smallButton" data-testid="tasks-today" @click="day = today">{{ m.day.today }}</button>
        <button type="button" :class="dayArrow" :aria-label="m.day.next" @click="day = addDays(day, 1)">›</button>
        <h2 class="ml-2 text-xl font-bold">{{ dayLabel }}</h2>
      </div>
      <h2 v-else class="text-xl font-bold">{{ m.undatedHeading }}</h2>
    </TagListBar>

    <form v-if="canAdd" class="flex gap-2" @submit.prevent="add">
      <input
        v-model="newTitle" maxlength="500"
        :placeholder="addLabel"
        :aria-label="addLabel"
        class="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-base text-ink"
      >
      <button type="submit" :class="primaryButton">{{ m.add }}</button>
    </form>
    <HashTagHints v-if="canAdd" class="-mt-4" :text="newTitle" @pick="newTitle = $event" />

    <!-- SPEC §5 Tasks: one muted line above the list, never a stack of them. -->
    <p class="text-muted" :role="allDoneToday ? 'status' : undefined" data-testid="tasks-line">{{ topLine }}</p>

    <button
      v-if="doneInList"
      type="button"
      :class="[smallButton, 'self-end']"
      data-testid="clear-done"
      @click="clearCrossedOff"
    >
      {{ m.clearDone(doneInList) }}
    </button>
    <!-- SPEC §2 Undo in place: Clear crossed-off leaves its Undo where the button was. -->
    <UndoLine v-for="l in undoable.ownLines(listKey)" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />

    <TagSections :sections="sections" :folded="folded" @fold="toggleFold">
      <template #default="{ section }">
        <ul class="flex flex-col gap-2">
          <template v-for="e in undoable.placed(section.items, sectionList(section.key))" :key="e.key">
            <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
            <TaskItem v-else :task="e.row" :today="today" :routine="routineFor(e.row)" v-on="rowEvents(e.row)" />
          </template>
        </ul>
      </template>
    </TagSections>
    <!-- Grouped, crossed-off tasks stay together at the end. -->
    <ul v-if="rest.length" class="flex flex-col gap-2">
      <template v-for="e in undoable.placed(rest, listKey)" :key="e.key">
        <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
        <TaskItem v-else :task="e.row" :today="today" :routine="routineFor(e.row)" v-on="rowEvents(e.row)" />
      </template>
    </ul>

    <TaskEditor :task="editing" :is-new="isNew" @save="saveEdit" @delete="remove" @close="editing = null" />
  </main>
</template>

<script setup lang="ts">
import HashTagHints from '@/tags/components/HashTagHints.vue'
import { useOpenLinked } from '@/router/links'
// SPEC §5 Tasks: daily list (with carry-over), scheduling for other days, and the Undated list.
import { useRows } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import TaskItem from '@/tasks/components/TaskItem.vue'
import TaskEditor from '@/tasks/components/TaskEditor.vue'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { addDays, daysBetween } from '@/time/days'
import { cancelTask, clearDone, clearedForDay, moveTask, tasksForDay, toggleDone, undatedTasks } from '@/tasks/rules'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'
import { useRouter } from 'vue-router'
import { messages } from '@/messages'
import type { TaskRow } from '@/sync/types'
import { shortDay } from '@/ui/dates'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { primaryButton, selected, smallButton } from '@/ui/styles'
import { blankTask } from '@/tasks/actions'

const brain = useBrainStore()
const m = messages.tasks
const { today, timeZone } = useToday()

const view = ref<'day' | 'undated'>('day')
const day = ref(today.value)
// When midnight passes while the app is open on today, follow it to the new day.
watch(today, (next, prev) => {
  if (day.value === prev) day.value = next
})

const all = useRows('tasks')
const list = computed(() => (view.value === 'undated' ? undatedTasks(all.value) : tasksForDay(all.value, day.value, today.value, timeZone.value)))

const offset = computed(() => daysBetween(today.value, day.value))
const dayLabel = computed(() => {
  if (offset.value === 0) return m.day.today
  if (offset.value === 1) return m.day.tomorrow
  if (offset.value === -1) return m.day.yesterday
  return shortDay(day.value)
})

const emptyText = computed(() => {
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
  if (view.value === 'day' && offset.value === 0) return m.pastYouToday
  return m.intro
})

// SPEC §2 Tags on every list: Show only and Group by tag, shared by the day lists and Undated. Crossed-off tasks
// aren't grouped (SPEC §5 Tasks).
const { choices: tagChoices, view: tagView, setView: setTagView, sections, rest, folded, toggleFold, sectionOf } = useTagList(
  'tasks', 'task', list, (t) => t.id, (t) => t.status === 'open',
)
const sectionList = (key: string) => (key === 'all' ? listKey.value : `${listKey.value}:${key}`)

// SPEC §5 Tasks: "Clear crossed-off" hides done tasks from the list; they stay in history and stats.
const doneInList = computed(() => list.value.filter((t) => t.status === 'done').length)
// SPEC §2 Undo in place: each day and tab keeps its own lines (each tag section is a list of its own).
const undoable = useUndoInPlace()
const listKey = computed(() => (view.value === 'undated' ? 'undated' : day.value))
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

const newTitle = ref('')
const addLabel = computed(() =>
  view.value === 'undated' ? m.addPlaceholderUndated : m.addPlaceholder(offset.value === 0 || offset.value === 1 ? dayLabel.value.toLowerCase() : dayLabel.value),
)
const canAdd = computed(() => view.value === 'undated' || offset.value >= 0)
async function add() {
  await brain.addTask({ title: newTitle.value, due_date: view.value === 'undated' ? null : day.value, source: 'manual' })
  newTitle.value = ''
}

const editing = ref<TaskRow | null>(null)
const isNew = ref(false)
function edit(t: TaskRow) {
  isNew.value = false
  editing.value = t
}
// SPEC §2 Adding looks alike: + New task opens the editor for the day (or Undated) I'm looking at.
function startNew() {
  isNew.value = true
  editing.value = blankTask(view.value === 'undated' ? null : offset.value < 0 ? today.value : day.value)
}
// Opened from a link (search or the calendar): show its day and open its editor.
useOpenLinked('task', all, (task) => {
  if (task.due_date) {
    view.value = 'day'
    day.value = task.due_date < today.value && task.status === 'open' ? today.value : task.due_date
  } else view.value = 'undated'
  edit(task)
})
async function saveEdit(t: TaskRow, tags: string[]) {
  if (isNew.value) await brain.addTask({ ...t, source: 'manual', tags })
  else await brain.saveTask(t, tags)
  editing.value = null
}
// SPEC §5 Tasks: a task that keeps slipping moves to tomorrow or Undated in one tap, with Undo.
async function move(t: TaskRow, dueDate: string | null) {
  const place = placeOf(t)
  await brain.saveTask(moveTask(t, dueDate))
  undoable.offer(dueDate ? messages.undo.movedTomorrow(t.title) : messages.undo.movedUndated(t.title), () => brain.saveTask(t), place)
}

// ---------- Steps and Break it down (SPEC §5 Tasks) ----------
const routines = useRows('routines')
const routineFor = (t: TaskRow) => routines.value.find((r) => r.task_id === t.id) ?? null
const router = useRouter()
/** What a task row's buttons do. */
function rowEvents(t: TaskRow) {
  return {
    toggle: () => brain.saveTask(toggleDone(t)),
    edit: () => edit(t),
    delete: () => remove(t),
    cancel: () => brain.saveTask(cancelTask(t)),
    tomorrow: () => move(t, addDays(today.value, 1)),
    undated: () => move(t, null),
    steps: (change: (notes: string) => string) => brain.saveTaskNotes(t.id, change),
    breakdown: () => router.push({ name: 'routines', query: { breakdown: t.id } }),
  }
}
async function remove(t: TaskRow) {
  const place = placeOf(t)
  const putBack = await brain.deleteTask(t.id)
  if (editing.value?.id === t.id) editing.value = null
  undoable.offer(messages.undo.deleted(t.title), putBack, place)
}

const tab = 'min-h-11 flex-1 rounded-xl px-3 text-sm font-medium'
// SPEC §2 Choices look alike: the chosen tab is the soft tint with a check mark.
const tabOn = [selected, 'border'].join(' ')
const dayArrow = 'flex size-11 items-center justify-center rounded-xl border border-line text-xl'
</script>
