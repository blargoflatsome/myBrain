<template>
  <AppPage>
    <PageHeading :heading="m.heading" :intro="m.intro" intro-test-id="habits-tagline">
      <NewButton :label="m.add" data-testid="new-habit" @click="startNew" />
    </PageHeading>

    <p v-if="!habits.length" class="text-muted">{{ m.empty }}</p>
    <!-- SPEC §5 Habits: Pause all streaks says so here, in one muted line. -->
    <p v-else-if="pausedNow" class="text-muted" data-testid="habits-paused">{{ m.pausedLine }}</p>

    <!-- SPEC §5 Habits, Tags: grouped, the tag sections replace Today and Not today. -->
    <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView" />
    <template v-if="!tagView.grouped">
      <section v-if="todayShown.length" class="flex flex-col gap-2">
        <h2 class="text-lg font-semibold">{{ m.todayHeading }}</h2>
        <ul :class="twoColumns ? 'grid grid-cols-2 items-start gap-2' : 'flex flex-col gap-2'">
          <HabitItem v-for="h in todayShown" :key="h.id" v-bind="itemProps(h)" v-on="itemEvents(h)" />
        </ul>
      </section>
      <section v-if="notTodayShown.length" class="flex flex-col gap-2">
        <h2 class="text-lg font-semibold">{{ m.notTodayHeading }}</h2>
        <ul :class="twoColumns ? 'grid grid-cols-2 items-start gap-2' : 'flex flex-col gap-2'">
          <HabitItem v-for="h in notTodayShown" :key="h.id" v-bind="itemProps(h)" v-on="itemEvents(h)" />
        </ul>
      </section>
    </template>
    <TagSections v-else :sections="sections" :level="2" :folded="folded" @fold="toggleFold">
      <template #default="{ section }">
        <ul :class="twoColumns ? 'grid grid-cols-2 items-start gap-2' : 'flex flex-col gap-2'">
          <HabitItem v-for="h in section.items" :key="h.id" v-bind="itemProps(h)" v-on="itemEvents(h)" />
        </ul>
      </template>
    </TagSections>

    <HabitEditor :habit="editing" :is-new="isNew" @save="save" @delete="remove" @close="editing = null" />
    <!-- SPEC §2 Confirm before impact: a habit goes with its history, so the row's trash can asks first. -->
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
// SPEC §5 Habits: today's habits with their timer deadlines, streaks and best streaks.
import AppPage from '@/components/AppPage.vue'
import { useOpenLinked } from '@/router/links'
import { useRows, readRows } from '@/sync/useRows'
import { useNow } from '@/composables/useNow'
import { computed, ref, watch } from 'vue'
import HabitEditor from '@/habits/components/HabitEditor.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { dayStatus, deadline, dueByMidnight, isScheduled, keptLately, newHabit, openPause, streaks, type DayStatus } from '@/habits/rules'
import { addDays } from '@/time/days'
import { messages } from '@/messages'
import { useTwoColumns } from '@/ui/pageWidth'
import { momentLabel } from '@/ui/dates'
import type { HabitRow } from '@/sync/types'
import PageHeading from '@/components/PageHeading.vue'
import NewButton from '@/components/NewButton.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import HabitItem from '@/habits/components/HabitItem.vue'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useTagList } from '@/tags/useTagList'

const brain = useBrainStore()
const twoColumns = useTwoColumns()
const m = messages.habits
const { today, timeZone } = useToday()

const habits = useRows('habits')
const logs = useRows('habit_logs')
const pauses = useRows('habit_pauses')
const pausedNow = computed(() => !!openPause(pauses.value))

// A clock that ticks each minute, so a timer running out shows as missed without a reload.
const now = useNow()

// SPEC §5 Habits: a timer runs out at its deadline. This only changes when one of today's or yesterday's
// deadlines passes, so the minute clock doesn't redo the work below every minute.
const deadlinesPassed = computed(() => {
  const at = now.value.getTime()
  const yesterday = addDays(today.value, -1)
  return habits.value.filter((h) => at > deadline(h, today.value, timeZone.value)).length +
    habits.value.filter((h) => at > deadline(h, yesterday, timeZone.value)).length
})

// Record misses and refresh cached streaks whenever habits, the day or a deadline changes, and once this session's
// download finishes: check-ins from another device may only be here now.
watch(
  [() => habits.value.map((h) => h.id).join(), today, deadlinesPassed, () => brain.habitsReady, () => brain.syncedCount],
  () => brain.refreshHabits(habits.value, now.value, timeZone.value),
  { immediate: true },
)

const scheduledToday = computed(() => habits.value.filter((h) => isScheduled(h, today.value)))
const notToday = computed(() => habits.value.filter((h) => !isScheduled(h, today.value)))

// SPEC §2 Tags on every list. Grouped, habits due today come first within each tag's section.
const ordered = computed(() => [...scheduledToday.value, ...notToday.value])
const { choices: tagChoices, view: tagView, setView: setTagView, shown, sections, folded, toggleFold } = useTagList('habits', 'habit', ordered, (h) => h.id)
const todayShown = computed(() => shown.value.filter((h) => isScheduled(h, today.value)))
const notTodayShown = computed(() => shown.value.filter((h) => !isScheduled(h, today.value)))

/**
 * Each habit's status today and streaks, straight from the logs (so they are right even before the cached numbers
 * are refreshed), worked out once per change rather than for every place the page shows them.
 */
const byHabit = computed(() => {
  const map = new Map<string, { status: DayStatus; streak: { current: number; best: number }; kept: { kept: number; total: number } }>()
  for (const h of habits.value) {
    const streak = streaks(h, logs.value, now.value, timeZone.value, pauses.value)
    map.set(h.id, {
      status: dayStatus(h, today.value, logs.value, now.value, timeZone.value, pauses.value),
      streak,
      kept: keptLately(h, logs.value, now.value, timeZone.value, pauses.value, streak.best),
    })
  }
  return map
})
const none = { status: 'not_scheduled' as DayStatus, streak: { current: 0, best: 0 }, kept: { kept: 0, total: 0 } }
const streakOf = (h: HabitRow) => (byHabit.value.get(h.id) ?? none).streak
const keptOf = (h: HabitRow) => (byHabit.value.get(h.id) ?? none).kept
const status = (h: HabitRow) => (byHabit.value.get(h.id) ?? none).status
function dueText(h: HabitRow) {
  if (dueByMidnight(h, today.value)) return m.dueToday
  return m.dueBy(momentLabel(new Date(deadline(h, today.value, timeZone.value)).toISOString()))
}

/** What a habit's row shows: its check-in when it's due today, its days when it isn't. */
function itemProps(h: HabitRow) {
  const due = isScheduled(h, today.value)
  return {
    habit: h, due, status: status(h), streak: streakOf(h), kept: keptOf(h),
    dueText: due ? dueText(h) : '', justDone: justDone.value === h.id, celebrated: celebrated.value === h.id,
  }
}
function itemEvents(h: HabitRow) {
  return { toggle: () => toggle(h), edit: () => edit(h), delete: () => askDelete(h) }
}

const celebrated = ref<string | null>(null)
const justDone = ref<string | null>(null)
async function toggle(h: HabitRow) {
  const before = streakOf(h).best
  const kind = await brain.toggleHabit(h, new Date(), timeZone.value)
  now.value = new Date()
  justDone.value = kind === 'complete' ? h.id : null
  const after = streaks(h, await readRows('habit_logs'), now.value, timeZone.value, pauses.value).best
  celebrated.value = kind === 'complete' && after > before && before > 0 ? h.id : null
}

const editing = ref<HabitRow | null>(null)
const isNew = ref(false)
function startNew() {
  isNew.value = true
  editing.value = newHabit('', '', timeZone.value)
}
function edit(h: HabitRow) {
  isNew.value = false
  editing.value = h
}
// Opened from a link (search): open its editor.
useOpenLinked('habit', habits, edit)
async function save(h: HabitRow, tags: string[]) {
  if (isNew.value) await brain.addHabit({ ...h, tags }, new Date(), timeZone.value)
  else await brain.saveHabit(h, tags, new Date(), timeZone.value)
  editing.value = null
}
async function remove(h: HabitRow) {
  await brain.deleteHabit(h.id)
  confirmDialog.value?.close()
  if (editing.value?.id === h.id) editing.value = null
  deleting.value = null
}
const deleting = ref<HabitRow | null>(null)
const confirmDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
function askDelete(h: HabitRow) {
  deleting.value = h
  confirmDialog.value?.open()
}

</script>
