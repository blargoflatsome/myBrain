<template>
  <AppPage width="wide">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
        <p class="text-muted">{{ m.intro }}</p>
      </div>
      <!-- SPEC §5 Dashboard, Widgets: always shown, so hidden parts are never out of reach. -->
      <!-- Arrange turns the Dashboard itself into tiles; Done, in its place, turns it back. -->
      <!-- Just the icon until Arrange is on; its name stays for screen readers. -->
      <AppButton
        ref="arrangeToggle"
        kind="accentOutline"
        class="shrink-0"
        :aria-label="arranging ? undefined : m.arrange"
        :title="arranging ? undefined : m.arrange"
        data-testid="dash-arrange"
        @click="arranging = !arranging"
      >
        <AppIcon :name="arranging ? 'check' : 'sliders'" />{{ arranging ? m.done : '' }}
      </AppButton>
    </div>

    <ArrangeBoard v-if="arranging" />
    <!-- Rows of one or two widgets (SPEC §5 Widgets, Side by side): side by side from 640 px, stacked on a phone. A half
       with nothing to show draws nothing (an empty box is hidden), so the other takes the whole row. -->
    <template v-for="row in arranging ? [] : rows" :key="row.join('|')">
      <div :class="columns > 1 ? [rowColumns[columns], '!items-stretch gap-6'] : 'flex flex-col gap-6 sm:flex-row'" data-testid="dash-row">
        <div v-for="id in row" :key="id" class="@container flex min-w-0 flex-col empty:hidden sm:flex-1 [&>*]:flex-1" :class="columns > 1 && id === 'chalkboard' ? 'col-span-full' : ''" :data-widget="id">
          <!-- The Chalkboard (SPEC §5 Dashboard): the count chalked on the left and the Post Its taped on the right; the
             count on top when it's narrow (a phone, or half width beside another widget). -->
          <div v-if="id === 'chalkboard'" class="chalkboard flex flex-col items-stretch gap-6 p-5 @xl:flex-row @xl:items-center" data-testid="dash-top">
            <WorstDayBoard v-if="stats" :days="stats.worstDay" />
            <div class="min-w-0 empty:hidden @xl:flex-1"><PostItBoard /></div>
          </div>
          <UpNextCard v-else-if="id === 'upNext'" />
          <ImportantWidget v-else-if="id === 'important'" />
          <FromVaultWidget v-else-if="id === 'fromVault'" />
          <DailyQuestWidget v-else-if="id === 'dailyQuest'" />
          <!-- Yesterday (SPEC §5 Dashboard). -->
          <section v-else-if="id === 'yesterday' && stats" :class="card" data-testid="dash-yesterday" aria-labelledby="dash-yesterday-heading">
            <h2 id="dash-yesterday-heading" class="text-lg font-semibold">{{ m.yesterdayHeading }}</h2>
            <p v-if="stats.yesterday.empty" class="text-muted">{{ m.yesterdayEmpty }}</p>
            <template v-else>
              <dl class="grid grid-cols-2 gap-3 @lg:grid-cols-4">
                <div class="flex flex-col">
                  <dt class="text-sm text-muted">{{ m.yesterdayHabits }}</dt>
                  <dd :class="smallNumber" data-testid="dash-yesterday-habits">{{ m.ofTotal(stats.yesterday.habits.kept, stats.yesterday.habits.scheduled) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-sm text-muted">{{ m.yesterdayRoutines }}</dt>
                  <dd :class="smallNumber" data-testid="dash-yesterday-routines">{{ m.ofTotal(stats.yesterday.routines.finished, stats.yesterday.routines.total) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-sm text-muted">{{ m.yesterdayTasks }}</dt>
                  <dd :class="smallNumber" data-testid="dash-yesterday-tasks">{{ m.ofTotal(stats.yesterday.tasks.done, stats.yesterday.tasks.due) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-sm text-muted">{{ m.yesterdayQuests }}</dt>
                  <dd :class="smallNumber" data-testid="dash-yesterday-quests">{{ stats.yesterday.quests.length }}</dd>
                </div>
              </dl>
              <ul v-if="stats.yesterday.quests.length" class="flex flex-wrap gap-2 text-sm" :aria-label="m.yesterdayQuests">
                <li v-for="(q, i) in stats.yesterday.quests" :key="i" class="rounded-full border border-line px-3 py-1" data-testid="dash-yesterday-quest">✓ {{ q }}</li>
              </ul>
              <ul v-if="stats.yesterday.routines.list.length" class="flex flex-wrap gap-2 text-sm" :aria-label="m.yesterdayRoutines">
                <li
                  v-for="r in stats.yesterday.routines.list"
                  :key="r.id"
                  class="rounded-full border border-line px-3 py-1"
                  data-testid="dash-yesterday-routine"
                >
                  {{ r.done >= r.total ? '✓ ' : '' }}{{ r.title }} {{ r.done }}/{{ r.total }}
                </li>
              </ul>
            </template>
            <!-- Yesterday's leftovers (SPEC §5 Dashboard): tasks due yesterday still open, with Undated and Let it go. -->
            <div v-if="leftoversShown.length" class="flex flex-col gap-2" data-testid="dash-leftovers">
              <h3 class="text-sm font-semibold">{{ m.leftoversHeading }}</h3>
              <ul class="flex flex-col gap-2">
                <template v-for="{ key, row: task, line } in leftoversShown" :key="key">
                  <UndoLine v-if="line" :line="line" in-box class="!pl-0" @undo="(el) => undoable.run(line, el)" />
                  <li v-else-if="task" class="flex flex-wrap items-center justify-between gap-2" data-testid="dash-leftover">
                    <span class="min-w-0 break-words">{{ task.title }}</span>
                    <span class="flex shrink-0 gap-2">
                      <AppButton kind="small" :aria-label="m.leftoverUndated(task.title)" @click="leftoverUndated(task)">{{ m.undated }}</AppButton>
                      <AppButton v-if="!task.parent_id" kind="small" :aria-label="m.leftoverLetGo(task.title)" @click="leftoverLetGo(task)">{{ m.letGo }}</AppButton>
                    </span>
                  </li>
                </template>
              </ul>
            </div>
            <ul v-if="yesterdayTrophies.length" class="flex flex-wrap gap-2 text-sm" :aria-label="t.yesterday">
              <li v-for="item in yesterdayTrophies" :key="item.id" class="flex items-center gap-1 rounded-full border border-line px-3 py-1" data-testid="dash-yesterday-trophy">
                <AppIcon name="trophy" class="text-done" />{{ trophyName(item) }}
              </li>
            </ul>
          </section>

          <!-- Favorite Vault buckets (SPEC §5 The Vault) -->
          <section v-else-if="id === 'favorites' && stats?.favorites.length" :class="card" data-testid="dash-favorites" aria-labelledby="dash-favorites-heading">
            <h2 id="dash-favorites-heading" class="text-lg font-semibold">{{ m.favoritesHeading }}</h2>
            <div class="flex flex-col gap-2">
              <RouterLink
                v-for="b in stats.favorites"
                :key="b.id"
                :to="linkTo({ kind: 'bucket', bucket: b.id })"
                class="rounded-xl border border-line px-3 py-2 font-medium [overflow-wrap:anywhere] hover:border-accent hover:bg-surface"
                data-testid="dash-favorite"
              >
                {{ b.name }}
              </RouterLink>
            </div>
          </section>

          <!-- SPEC §5 Trophies: newest levels, everything by category, and the locked ones in a window. -->
          <TrophiesSection v-else-if="id === 'trophies' && stats" :items="board.items" />
        </div>
      </div>
    </template>

    <!-- Hidden, not forgotten (SPEC §2 Folded away, never out of sight). -->
    <p v-if="dashboard.hiddenCount && !arranging" class="flex flex-wrap items-center gap-x-2 text-sm text-muted" data-testid="dash-hidden">
      {{ m.hiddenCount(dashboard.hiddenCount) }} ·
      <AppButton kind="link" @click="startArranging">{{ m.arrange }}</AppButton>
    </p>
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard: its parts (widgets) in my order: days since your worst day, Post Its, Up next, yesterday,
// Important, favorite buckets and Trophies. Updates live.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { linkTo } from '@/router/links'
import { readDayData } from '@/journal/dayData'
import { readRows, useDeviceQuery } from '@/sync/useRows'
import { readTables } from '@/sync/db'
import { loadVisibleBuckets } from '@/vault/sharing'
import { dayStats } from '@/journal/stats'
import { useNow } from '@/composables/useNow'
import AppIcon from '@/components/AppIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import PostItBoard from '@/postits/components/PostItBoard.vue'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { daysSinceWorstDay, favoriteBuckets, yesterdayLeftovers, yesterdaySummary } from '@/dashboard/stats'
import UpNextCard from '@/dashboard/components/UpNextCard.vue'
import WorstDayBoard from '@/dashboard/components/WorstDayBoard.vue'
import { moveTask } from '@/tasks/rules'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import type { TaskRow } from '@/sync/types'
import { addDays } from '@/time/days'
import { messages } from '@/messages'
import { card, smallNumber } from '@/ui/styles'
import TrophiesSection from '@/trophies/components/TrophiesSection.vue'
import ImportantWidget from '@/dashboard/components/ImportantWidget.vue'
import FromVaultWidget from '@/dashboard/components/FromVaultWidget.vue'
import DailyQuestWidget from '@/dashboard/components/DailyQuestWidget.vue'
import ArrangeBoard from '@/dashboard/components/ArrangeBoard.vue'
import { useDashboardStore } from '@/stores/dashboard'
import { dashboardRows } from '@/dashboard/widgets'
import { rowColumns, useColumns } from '@/ui/pageWidth'
import { useTrophyBoard } from '@/trophies/useTrophyBoard'
import { earnedOn, trophyName } from '@/trophies/board'

const brain = useBrainStore()
const m = messages.dashboard

// SPEC §5 Dashboard, Widgets: my order, without the parts I've hidden.
const dashboard = useDashboardStore()
onMounted(() => void dashboard.load())
const columns = useColumns()
// SPEC §2 Columns: with the full width on, the widgets flow two or three to a row in my order, each taking the next free
// place (one with nothing to show takes none), and the Chalkboard keeps the whole width.
const rows = computed(() => {
  const mine = dashboardRows(dashboard.layout)
  return columns.value > 1 ? [mine.flat()] : mine
})
// Arrange mode (SPEC §5 Widgets, Arrange). From the "parts hidden" line, focus goes up to Done.
const arranging = ref(false)
const arrangeToggle = ref<InstanceType<typeof AppButton> | null>(null)
function startArranging() {
  arranging.value = true
  arrangeToggle.value?.focus()
}

const { today, timeZone } = useToday()
const cm = messages.celebrations
const t = cm.trophies

// Trophies (SPEC §5 Trophies): every trophy with its level and progress; yesterday's go in the yesterday box.
const board = useTrophyBoard()
const yesterdayTrophies = computed(() => earnedOn(board.value.items, addDays(today.value, -1)))

// A clock that ticks each minute, so yesterday's numbers follow the time of day.
const now = useNow()

const stats = useDeviceQuery(
  async (db, me) => {
    const day = await readDayData(db)
    const { journal } = await readTables(db, { journal: 'journal_entries' })
    // Shared buckets carry my own star (SPEC §5 Shared Vaults).
    const buckets = await loadVisibleBuckets(db, me)
    return {
      yesterday: yesterdaySummary(dayStats(day, addDays(today.value, -1), now.value, timeZone.value)),
      leftovers: yesterdayLeftovers(day.tasks, today.value),
      worstDay: daysSinceWorstDay(journal, today.value),
      favorites: favoriteBuckets(buckets),
    }
  },
  null,
  [now, today],
)



// Yesterday's leftovers (SPEC §5 Dashboard): Undated or Let it go (cancel), each with Undo in place (SPEC §2).
const undoable = useUndoInPlace()
const leftoversShown = computed(() => undoable.placed(stats.value?.leftovers ?? []))
const placeOf = (task: TaskRow) => ({ row: { id: task.id, in: stats.value?.leftovers ?? [] } })
async function leftoverUndated(task: TaskRow) {
  const place = placeOf(task)
  await brain.saveTask(moveTask(task, null))
  undoable.offer(messages.undo.movedUndated(task.title), () => brain.saveTask(task), place)
}
async function leftoverLetGo(task: TaskRow) {
  const place = placeOf(task)
  const steps = (await readRows('tasks')).filter((t) => t.parent_id === task.id && t.status === 'open')
  await brain.cancelTaskWithSteps(task)
  undoable.offer(messages.undo.cancelled(task.title), async () => {
    for (const row of [task, ...steps]) await brain.saveTask(row)
  }, place)
}
</script>
