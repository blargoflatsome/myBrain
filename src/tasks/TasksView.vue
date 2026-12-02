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

    <!-- SPEC §5 Tasks: moving between days works like the Calendar (bordered arrows, Today when elsewhere). -->
    <div v-if="view === 'day'" class="flex items-center gap-1">
      <button type="button" :class="dayArrow" :aria-label="m.day.previous" @click="day = addDays(day, -1)">‹</button>
      <button v-if="offset !== 0" type="button" :class="smallButton" data-testid="tasks-today" @click="day = today">{{ m.day.today }}</button>
      <button type="button" :class="dayArrow" :aria-label="m.day.next" @click="day = addDays(day, 1)">›</button>
      <h2 class="ml-2 text-xl font-bold">{{ dayLabel }}</h2>
    </div>
    <h2 v-else class="text-xl font-bold">{{ m.undatedHeading }}</h2>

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
      v-if="canPick"
      type="button"
      :class="[chip(pickOn), 'self-start']"
      :aria-pressed="pickOn"
      data-testid="pick-three"
      @click="setPick(!pickOn)"
    >
      <span v-if="pickOn" aria-hidden="true">✓ </span>{{ m.pickThree }}
    </button>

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

    <!-- SPEC §5 Tasks, Group Undated by tag: sections that fold, remembered on this device. -->
    <button
      v-if="canGroup"
      type="button"
      :class="[chip(groupOn), 'self-start']"
      :aria-pressed="groupOn"
      data-testid="group-by-tag"
      @click="setGroup(!groupOn)"
    >
      <span v-if="groupOn" aria-hidden="true">✓ </span>{{ m.groupByTag }}
    </button>
    <template v-if="grouping">
      <section v-for="g in groups" :key="g.key" class="flex flex-col gap-2" :data-testid="`tag-group-${g.key}`">
        <h3>
          <button
            type="button"
            class="flex min-h-11 items-center gap-1.5 text-left font-semibold"
            :aria-expanded="!folded.includes(g.key)"
            @click="toggleFold(g.key)"
          >
            <AppIcon :name="folded.includes(g.key) ? 'chevronDown' : 'chevronUp'" />{{ m.groupHeading(g.tag ? `#${g.tag.name}` : m.noTag, g.tasks.length) }}
          </button>
        </h3>
        <!-- Folded, but still found by the browser's Find in page, which opens it (hidden="until-found"); browsers
             without it simply keep it hidden. The wrapper carries no display style, so the attribute works. -->
        <div :hidden="folded.includes(g.key) ? 'until-found' : false" @beforematch="toggleFold(g.key)">
          <ul class="flex flex-col gap-2">
            <template v-for="e in undoable.placed(g.tasks, `${listKey}:${g.key}`)" :key="e.key">
              <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
              <TaskItem v-else :task="e.row" :today="today" :routine="routineFor(e.row)" v-on="rowEvents(e.row)" />
            </template>
          </ul>
        </div>
      </section>
    </template>
    <ul class="flex flex-col gap-2">
      <template v-for="e in undoable.placed(grouping ? crossedOff : shownTasks, listKey)" :key="e.key">
        <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
        <TaskItem v-else :task="e.row" :today="today" :routine="routineFor(e.row)" v-on="rowEvents(e.row)" />
      </template>
    </ul>
    <template v-if="picking && picked.rest.length">
      <button
        type="button"
        :class="[smallButton, 'self-start']"
        :aria-expanded="showRest"
        aria-controls="tasks-rest"
        data-testid="show-rest"
        @click="showRest = !showRest"
      >
        {{ showRest ? m.hideRest : m.showRest(picked.rest.length) }}
      </button>
      <ul v-show="showRest" id="tasks-rest" class="flex flex-col gap-2">
        <template v-for="e in undoable.placed(picked.rest, `${listKey}:rest`)" :key="e.key">
          <UndoLine v-if="e.line" :line="e.line" @undo="(el) => undoable.run(e.line!, el)" />
          <TaskItem v-else :task="e.row" :today="today" :routine="routineFor(e.row)" v-on="rowEvents(e.row)" />
        </template>
      </ul>
    </template>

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
import { cancelTask, clearDone, clearedForDay, GROUP_BY_TAG_FROM, groupByTag, moveTask, pickThree, tasksForDay, toggleDone, undatedTasks } from '@/tasks/rules'
import AppIcon from '@/components/AppIcon.vue'
import { readJson, writeJson } from '@/ui/storage'
import { useRouter } from 'vue-router'
import { messages } from '@/messages'
import type { TaskRow } from '@/sync/types'
import { shortDay } from '@/ui/dates'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { chip, primaryButton, selected, smallButton } from '@/ui/styles'
import { readKey, writeKey } from '@/ui/storage'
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

// SPEC §5 Tasks Pick 3: today's first 3 open tasks, the rest folded away. Remembered on this device.
const PICK_KEY = 'tasks.pickThree'
const pickOn = ref(readKey(PICK_KEY) === '1')
function setPick(on: boolean) {
  pickOn.value = on
  writeKey(PICK_KEY, on ? '1' : null)
}
const canPick = computed(() => view.value === 'day' && offset.value === 0 && list.value.filter((t) => t.status === 'open').length > 3)
const picking = computed(() => pickOn.value && canPick.value)
const picked = computed(() => pickThree(list.value))
const shownTasks = computed(() => (picking.value ? picked.value.shown : list.value))
const showRest = ref(false)

// SPEC §5 Tasks: "Clear crossed-off" hides done tasks from the list; they stay in history and stats.
const doneInList = computed(() => list.value.filter((t) => t.status === 'done').length)
// SPEC §2 Undo in place: each day and tab keeps its own lines (Pick 3's folded rest is a list of its own).
const undoable = useUndoInPlace()
const listKey = computed(() => (view.value === 'undated' ? 'undated' : day.value))
/** Where a task is shown right now, so its Undo line takes its place. */
function placeOf(t: TaskRow) {
  const group = grouping.value ? groups.value.find((g) => g.tasks.some((r) => r.id === t.id)) : undefined
  if (group) return { row: { id: t.id, in: group.tasks }, list: `${listKey.value}:${group.key}` }
  const rest = picking.value && picked.value.rest.some((r) => r.id === t.id)
  return { row: { id: t.id, in: rest ? picked.value.rest : shownTasks.value }, list: rest ? `${listKey.value}:rest` : listKey.value }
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

// ---------- Steps, Break it down and Group by tag (SPEC §5 Tasks) ----------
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
const itemTags = useRows('item_tags')
const tagRows = useRows('tags')
const GROUP_KEY = 'my-brain:tasks-group-by-tag'
const FOLDED_KEY = 'my-brain:tasks-folded-tags'
const groupOn = ref(readKey(GROUP_KEY) === '1')
function setGroup(on: boolean) {
  groupOn.value = on
  writeKey(GROUP_KEY, on ? '1' : null)
}
const groups = computed(() => (view.value === 'undated' ? groupByTag(list.value, itemTags.value, tagRows.value) : []))
const canGroup = computed(() => view.value === 'undated' && list.value.filter((t) => t.status === 'open').length >= GROUP_BY_TAG_FROM && groups.value.some((g) => g.tag))
const grouping = computed(() => groupOn.value && canGroup.value)
const crossedOff = computed(() => list.value.filter((t) => t.status === 'done'))
const folded = ref<string[]>(readJson<string[]>(FOLDED_KEY) ?? [])
function toggleFold(key: string) {
  folded.value = folded.value.includes(key) ? folded.value.filter((k) => k !== key) : [...folded.value, key]
  writeJson(FOLDED_KEY, folded.value)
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
