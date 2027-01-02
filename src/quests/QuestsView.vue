<template>
  <AppPage>
    <PageHeading :heading="m.heading" :intro="m.intro">
      <NewButton :label="m.newQuest" data-testid="new-quest" @click="startNew" />
    </PageHeading>

    <!-- The picker: what I have the energy and time for, then pick. -->
    <!-- SPEC §2 Columns: with room, the two questions and the button share a line, the button at the far right. -->
    <section class="flex gap-4 rounded-2xl border border-line bg-surface p-4" :class="columns > 1 ? 'flex-wrap items-end gap-x-8' : 'flex-col'" data-testid="quest-picker">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-medium">{{ m.energyLabel }}</legend>
        <div class="flex flex-wrap gap-2" role="group" :aria-label="m.energyLabel">
          <FilterChip :on="!energy" @click="energy = null">
            {{ m.any }}
          </FilterChip>
          <FilterChip v-for="e in ENERGY_LEVELS" :key="e" :on="energy === e" @click="energy = e">
            {{ m.energy[e] }}
          </FilterChip>
        </div>
      </fieldset>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-medium">{{ m.timeLabel }}</legend>
        <div class="flex flex-wrap gap-2" role="group" :aria-label="m.timeLabel">
          <FilterChip :on="!time" @click="time = null">
            {{ m.any }}
          </FilterChip>
          <FilterChip v-for="t in TIME_BUCKETS" :key="t" :on="time === t" @click="time = t">
            {{ m.time[t] }}
          </FilterChip>
        </div>
      </fieldset>

      <AppButton kind="primary" :class="columns > 1 ? 'ml-auto' : 'self-start'" @click="pick">
        <AppIcon name="shuffle" class="mr-1" />{{ m.pick }}
      </AppButton>
    </section>

    <section v-if="current" ref="resultBox" tabindex="-1" class="flex flex-col gap-3 rounded-2xl border border-line border-l-4 border-l-accent bg-surface p-4" data-testid="quest-result" aria-live="polite">
      <p class="text-sm text-muted">{{ m.resultHeading }}</p>
      <h2 class="text-xl font-semibold">{{ current.title }}</h2>
      <RichNotes :value="current.details" />
      <p class="flex flex-wrap gap-2 text-sm">
        <span v-if="current.energy_level" :class="tag">{{ m.energy[current.energy_level] }}</span>
        <span v-if="current.time_bucket" :class="tag">{{ m.time[current.time_bucket] }}</span>
        <span v-if="(current.times_picked ?? 0) > 1" class="text-muted">{{ m.pickedCount((current.times_picked ?? 1) - 1) }}</span>
      </p>
      <div class="flex flex-wrap gap-2">
        <AppButton kind="primarySmall" @click="accept(current)">{{ m.accept }}</AppButton>
        <AppButton kind="secondary" @click="pick">{{ m.reroll }}</AppButton>
        <AppButton kind="secondary" @click="finish(current, 'result')">{{ m.done }}</AppButton>
      </div>
    </section>
    <!-- SPEC §5 Random Quest: a task can come up too; it has its own buttons and leaves quest numbers alone. -->
    <section v-if="currentTask" class="flex flex-col gap-3 rounded-2xl border border-line border-l-4 border-l-accent bg-surface p-4" data-testid="quest-task-result" aria-live="polite">
      <p class="text-sm text-muted">{{ currentTask.parent_id ? m.stepResultHeading : m.taskResultHeading }}</p>
      <p v-if="currentTask.parent_id && parentName" class="text-sm text-muted break-words">{{ m.stepOf(parentName) }}</p>
      <h2 class="text-xl font-semibold break-words">{{ currentTask.title }}</h2>
      <p v-if="currentTask.parent_id" class="text-sm text-muted" data-testid="quest-step-line">{{ m.stepOnly }}</p>
      <RichNotes :value="currentTask.notes" />
      <div class="flex flex-wrap gap-2">
        <AppButton kind="primarySmall" @click="taskDone(currentTask)">{{ m.taskDone }}</AppButton>
        <AppButton v-if="!currentTask.due_date" kind="secondary" @click="doToday(currentTask)">{{ m.doToday }}</AppButton>
        <AppButton kind="secondary" @click="pick">{{ m.reroll }}</AppButton>
      </div>
    </section>
    <p v-if="notice" class="rounded-xl border border-line bg-surface p-3" role="status" data-testid="quest-notice">{{ notice }}</p>
    <!-- SPEC §2 Undo in place: Done on the picked quest leaves its Undo where the quest was shown. -->
    <UndoLine v-for="l in undoable.ownLines('result')" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />

    <section v-if="inProgressShown.length" class="flex flex-col gap-2">
      <h2 class="text-lg font-semibold">{{ m.inProgress }}</h2>
      <ul class="divide-y divide-line rounded-2xl border border-line bg-surface">
        <template v-for="{ key, row: q, line } in inProgressShown" :key="key">
          <UndoLine v-if="line" :line="line" in-box @undo="(el) => undoable.run(line, el)" />
          <li v-else-if="q" class="flex items-center gap-3 px-3 py-2">
            <span class="min-w-0 flex-1">{{ q.title }}</span>
            <AppButton kind="secondary" :aria-label="`${m.done}: ${q.title}`" @click="finish(q, 'progress')">{{ m.done }}</AppButton>
          </li>
        </template>
      </ul>
    </section>

    <section class="flex flex-col gap-3">
      <!-- SPEC §2 Tags on every list: the Tags button sits at the right of the list's heading. -->
      <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView">
        <h2 class="text-lg font-semibold">{{ m.allHeading }}</h2>
      </TagListBar>
      <p v-if="!open.length" class="text-muted">{{ m.empty }}</p>
      <UndoLine v-for="l in undoable.ownLines('all')" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
      <TagSections :sections="sections" :folded="folded" @fold="toggleFold">
        <template #default="{ section }">
          <ul v-if="shownIn(section).length" :class="columns > 1 ? `${cardColumns[columns]} gap-2 *:rounded-2xl *:border *:border-line *:bg-surface` : 'divide-y divide-line rounded-2xl border border-line bg-surface'" data-testid="quest-list">
            <template v-for="{ key, row: q, line } in shownIn(section)" :key="key">
              <UndoLine v-if="line" :line="line" in-box @undo="(el) => undoable.run(line, el)" />
              <li v-else-if="q" class="flex items-center gap-1 pr-1" data-testid="quest-row">
                <!-- The title gets the full width, with its chips on a line under it, so a long title never squeezes. -->
                <AppButton kind="bare" class="flex min-h-14 min-w-0 flex-1 flex-col items-start justify-center gap-1 self-stretch px-3 py-2 text-left hover:bg-bg" @click="edit(q)">
                  <span class="max-w-full break-words" data-testid="quest-title">{{ q.title }}</span>
                  <span class="flex flex-wrap gap-1.5 text-xs">
                    <span v-if="q.energy_level" :class="tag">{{ m.energy[q.energy_level] }}</span>
                    <span v-if="q.time_bucket" :class="tag">{{ m.time[q.time_bucket] }}</span>
                    <span v-if="doneCounts.get(q.id)" :class="tag" data-testid="quest-done-count">{{ m.doneCount(doneCounts.get(q.id)!) }}</span>
                  </span>
                </AppButton>
                <AppButton kind="small" class="shrink-0" :aria-label="m.pickThisLabel(q.title)" @click="pickThis(q)">
                  {{ m.pickThis }}
                </AppButton>
                <RowDelete :label="m.deleteLabel(q.title)" @click="remove(q)" />
              </li>
            </template>
          </ul>
        </template>
      </TagSections>
      <PageControls v-if="!tagView.grouped" v-model:page="page" :page-count="pageCount" :label="m.allHeading" />
    </section>

    <ConfirmCompleteParent ref="confirmComplete" @confirm="(t) => finishTask(t.id)" />
    <QuestEditor :quest="editing" :is-new="isNew" @save="saveEdit" @delete="remove" @close="editing = null" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Random Quest: pick a project from the bucket list when bored, filtered by time and energy.
import AppPage from '@/components/AppPage.vue'
import FilterChip from '@/components/FilterChip.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { useRows } from '@/sync/useRows'
import AppIcon from '@/components/AppIcon.vue'
import { computed, nextTick, ref } from 'vue'
import QuestEditor from '@/quests/components/QuestEditor.vue'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import RowDelete from '@/components/RowDelete.vue'
import { blankQuest } from '@/quests/actions'
import RichNotes from '@/components/RichNotes.vue'
import { useBrainStore } from '@/stores/brain'
import { byEffort, ENERGY_LEVELS, pickFromDraw, RECENT_PICKS, tasksInDraw, TIME_BUCKETS } from '@/quests/picker'
import { moveTask } from '@/tasks/rules'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import { parentTitle } from '@/tasks/subtasks'
import { useRoute, useRouter } from 'vue-router'
import { useToday } from '@/composables/useToday'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { messages } from '@/messages'
import { cardColumns, useColumns } from '@/ui/pageWidth'
import type { EnergyLevel,  QuestRow, TaskRow, TimeBucket } from '@/sync/types'
import PageControls from '@/components/PageControls.vue'
import { usePagination } from '@/composables/usePagination'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import type { TagSection } from '@/tags/listView'
import { useTagList } from '@/tags/useTagList'

const QUESTS_PER_PAGE = 10
const brain = useBrainStore()
const columns = useColumns()
const m = messages.quests

const all = useRows('quests')
const live = computed(() => all.value.filter((q) => !q.deleted_at))
// Easiest first, 10 at a time (SPEC §5 Random Quest).
const open = computed(() => live.value.filter((q) => q.status === 'open').sort(byEffort))
// SPEC §5 Random Quest, Tags: Show only and Group by tag. Grouped, the sections fold instead of coming in pages, so
// each heading's count is what's under it.
const { choices: tagChoices, view: tagView, setView: setTagView, shown, sections, folded, toggleFold, sectionOf } = useTagList('quests', 'quest', open, (q) => q.id)
const { page, pageCount, pageItems } = usePagination(shown, QUESTS_PER_PAGE)
const inProgress = computed(() => live.value.filter((q) => q.status === 'accepted'))

const energy = ref<EnergyLevel | null>(null)
const time = ref<TimeBucket | null>(null)
const currentId = ref<string | null>(null)
const current = computed(() => live.value.find((q) => q.id === currentId.value) ?? null)

// Tasks in the draw (SPEC §5 Random Quest): today's open tasks and Undated ones.
const { today } = useToday()
const allTasks = useRows('tasks')
const drawTasks = computed(() => tasksInDraw(allTasks.value, today.value))
const currentTaskId = ref<string | null>(null)
const currentTask = computed(() => drawTasks.value.find((t) => t.id === currentTaskId.value) ?? null)
// Tasks have no "last picked" to store, so the last few picked here are skipped, like recent quests.
const recentTasks = ref<string[]>([])
const notice = ref('')

async function pick() {
  notice.value = ''
  currentId.value = null
  currentTaskId.value = null
  const choice = pickFromDraw(live.value, drawTasks.value, { energy: energy.value, time: time.value }, recentTasks.value)
  if (!choice) {
    notice.value = m.nothingFits
    return
  }
  if (choice.kind === 'task') {
    recentTasks.value = [...recentTasks.value.filter((id) => id !== choice.id), choice.id].slice(-RECENT_PICKS)
    currentTaskId.value = choice.id
    return
  }
  await brain.pickQuest(choice.id)
  currentId.value = choice.id
}

// The step's Parent Task, named above it (SPEC §5 Random Quest): a step is offered alone, never the whole task.
const parentName = computed(() => (currentTask.value ? parentTitle(currentTask.value, allTasks.value) : null))
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
async function finishTask(id: string) {
  await brain.completeTask(id)
  currentTaskId.value = null
  notice.value = m.taskFinished
}
/** Done crosses it off the way Complete does; a Parent Task with open steps asks first (SPEC §5 Tasks, Sub-tasks). */
const taskDone = (t: TaskRow) => confirmComplete.value?.ask(t, () => finishTask(t.id))
async function doToday(t: TaskRow) {
  await brain.saveTask(moveTask(t, today.value))
  notice.value = m.taskToday
}

async function accept(q: QuestRow) {
  await brain.acceptQuest(q.id)
  currentId.value = null
  notice.value = m.accepted
}

// I can choose one myself instead of rolling (SPEC §5 Random Quest); it counts as a pick like any other.
const resultBox = ref<HTMLElement | null>(null)
async function pickThis(q: QuestRow) {
  notice.value = ''
  currentTaskId.value = null
  await brain.pickQuest(q.id)
  currentId.value = q.id
  await nextTick()
  resultBox.value?.scrollIntoView({ block: 'nearest' })
  resultBox.value?.focus()
}

// Done and delete happen straight away, with Undo in place (SPEC §2).
const undoable = useUndoInPlace()
const inProgressShown = computed(() => undoable.placed(inProgress.value, 'progress'))
/** A section's rows on screen: the whole list a page at a time, or everything under a tag. */
const rowsIn = (s: TagSection<QuestRow>) => (tagView.value.grouped ? s.items : pageItems.value)
const listOf = (s: TagSection<QuestRow>) => (tagView.value.grouped ? `all:${s.key}` : 'all')
const shownIn = (s: TagSection<QuestRow>) => undoable.placed(rowsIn(s), listOf(s))
/** Where a quest is shown right now, so its Undo line takes its place. A tag's last quest takes its section along, so its Undo is a line of its own. */
function placeOf(q: QuestRow) {
  const section = sectionOf(q.id)
  if (!section || (tagView.value.grouped && section.items.length === 1)) return { list: 'all' }
  return { row: { id: q.id, in: rowsIn(section) }, list: listOf(section) }
}
/** Done from the picked quest ('result', a line of its own) or from its In progress row. */
async function finish(q: QuestRow, from: 'result' | 'progress') {
  const before = { ...q }
  const place = from === 'progress' ? { row: { id: q.id, in: inProgress.value }, list: 'progress' } : { list: 'result' }
  const logId = await brain.finishQuest(q)
  if (currentId.value === q.id) currentId.value = null
  notice.value = ''
  undoable.offer(messages.undo.questDone(q.title), () => brain.unfinishQuest(before, logId), place)
}

const editing = ref<QuestRow | null>(null)
const isNew = ref(false)
function edit(q: QuestRow) {
  isNew.value = false
  editing.value = q
}
// SPEC §5 Random Quest: + New quest, starting as Ugh and 30 min like every new quest.
function startNew() {
  isNew.value = true
  editing.value = blankQuest()
}
// The Dashboard's Daily Quest "Create a quest" opens + New quest (SPEC §5 Dashboard).
const route = useRoute()
const router = useRouter()
if (route.query.new) {
  startNew()
  void router.replace({ query: {} })
}
// Opened from a link (search): open its editor.
useOpenLinked('quest', all, edit)
async function saveEdit(q: QuestRow, tags: string[]) {
  if (isNew.value) await brain.addQuest({ ...q, tags })
  else await brain.saveQuest(q, tags)
  editing.value = null
}
async function remove(q: QuestRow) {
  const place = placeOf(q)
  const putBack = await brain.deleteQuest(q.id)
  if (currentId.value === q.id) currentId.value = null
  if (editing.value?.id === q.id) editing.value = null
  undoable.offer(messages.undo.deleted(q.title), putBack, place)
}

// How many times each quest has been done (they can be done again).
const logs = useRows('quest_logs')
const doneCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const l of logs.value) counts.set(l.quest_id, (counts.get(l.quest_id) ?? 0) + 1)
  return counts
})

/** A small grey label for energy and time. */
const tag = 'rounded-full bg-bg px-2 py-0.5 text-muted'
</script>
