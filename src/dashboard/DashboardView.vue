<template>
  <main class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 pt-8 md:px-8 pb-28">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
        <p class="text-muted">{{ m.intro }}</p>
      </div>
      <!-- SPEC §5 Dashboard, Widgets: always shown, so hidden parts are never out of reach. -->
      <!-- Arrange turns the Dashboard itself into tiles; Done, in its place, turns it back. -->
      <!-- Just the icon until Arrange is on; its name stays for screen readers. -->
      <button
        ref="arrangeToggle"
        type="button"
        :class="[arrangeButton, arranging ? 'px-3' : 'min-w-11 justify-center']"
        :aria-label="arranging ? undefined : m.arrange"
        :title="arranging ? undefined : m.arrange"
        data-testid="dash-arrange"
        @click="arranging = !arranging"
      >
        <AppIcon :name="arranging ? 'check' : 'sliders'" />{{ arranging ? m.done : '' }}
      </button>
    </div>

    <ArrangeBoard v-if="arranging" />
    <!-- Rows of one or two widgets (SPEC §5 Widgets, Side by side): side by side from 640 px, stacked on a phone. A half
       with nothing to show draws nothing (an empty box is hidden), so the other takes the whole row. -->
    <template v-for="row in arranging ? [] : rows" :key="row.join('|')">
      <div class="flex flex-col gap-6 sm:flex-row" data-testid="dash-row">
        <div v-for="id in row" :key="id" class="@container flex min-w-0 flex-col empty:hidden sm:flex-1 [&>*]:flex-1" :data-widget="id">
          <!-- The Chalkboard (SPEC §5 Dashboard): the count chalked on the left and the Post Its taped on the right; the
             count on top when it's narrow (a phone, or half width beside another widget). -->
          <div v-if="id === 'chalkboard'" class="chalkboard flex flex-col items-stretch gap-6 p-5 @xl:flex-row @xl:items-center" data-testid="dash-top">
            <WorstDayBoard v-if="stats" :days="stats.worstDay" />
            <div class="min-w-0 empty:hidden @xl:flex-1"><PostItBoard /></div>
          </div>
          <UpNextCard v-else-if="id === 'upNext'" />
          <ImportantWidget v-else-if="id === 'important'" />
          <FromVaultWidget v-else-if="id === 'fromVault'" />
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
                      <button type="button" :class="smallButton" :aria-label="m.leftoverUndated(task.title)" @click="leftoverUndated(task)">{{ m.undated }}</button>
                      <button type="button" :class="smallButton" :aria-label="m.leftoverLetGo(task.title)" @click="leftoverLetGo(task)">{{ m.letGo }}</button>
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
            <div class="grid grid-cols-1 gap-3 @lg:grid-cols-2">
              <RouterLink
                v-for="f in stats.favorites"
                :key="f.bucket.id"
                :to="linkTo({ kind: 'bucket', bucket: f.bucket.id })"
                class="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-bg p-4 hover:border-accent"
                data-testid="dash-favorite"
              >
                <span class="font-semibold"><AppIcon name="star" class="mr-1 text-star" />{{ f.bucket.name }}</span>
                <ul v-if="f.newest.length" class="flex flex-col gap-1 text-sm">
                  <li v-for="i in f.newest" :key="i.id" class="truncate">{{ i.title }}</li>
                </ul>
                <p v-else class="text-sm text-muted">{{ messages.vault.empty }}</p>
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
      <button type="button" class="min-h-11 underline underline-offset-4" @click="startArranging">{{ m.arrange }}</button>
    </p>
  </main>
</template>

<script setup lang="ts">
import { linkTo } from '@/router/links'
// SPEC §5 Dashboard: its parts (widgets) in my order: days since your worst day, Post Its, Up next, yesterday,
// Important, favorite buckets and Trophies. Updates live.
import { readDayData } from '@/journal/dayData'
import { useDeviceQuery } from '@/sync/useRows'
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
import { cancelTask, moveTask } from '@/tasks/rules'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import type { TaskRow } from '@/sync/types'
import { addDays } from '@/time/days'
import { messages } from '@/messages'
import { card, smallButton, smallNumber } from '@/ui/styles'
import TrophiesSection from '@/trophies/components/TrophiesSection.vue'
import ImportantWidget from '@/dashboard/components/ImportantWidget.vue'
import FromVaultWidget from '@/dashboard/components/FromVaultWidget.vue'
import ArrangeBoard from '@/dashboard/components/ArrangeBoard.vue'
import { useDashboardStore } from '@/stores/dashboard'
import { dashboardRows } from '@/dashboard/widgets'
import { useTrophyBoard } from '@/trophies/useTrophyBoard'
import { earnedOn, trophyName } from '@/trophies/board'

const brain = useBrainStore()
const m = messages.dashboard

// SPEC §5 Dashboard, Widgets: my order, without the parts I've hidden.
const dashboard = useDashboardStore()
onMounted(() => void dashboard.load())
const rows = computed(() => dashboardRows(dashboard.layout))
// Arrange mode (SPEC §5 Widgets, Arrange). From the "parts hidden" line, focus goes up to Done.
const arranging = ref(false)
const arrangeToggle = ref<HTMLButtonElement | null>(null)
function startArranging() {
  arranging.value = true
  arrangeToggle.value?.focus()
}
const arrangeButton = 'flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-accent/60 text-sm font-medium text-accent'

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
    const { journal, vaultItems } = await readTables(db, {
      journal: 'journal_entries',
      vaultItems: 'vault_items',
    })
    // Shared buckets carry my own star (SPEC §5 Shared Vaults).
    const buckets = await loadVisibleBuckets(db, me)
    return {
      yesterday: yesterdaySummary(dayStats(day, addDays(today.value, -1), now.value, timeZone.value)),
      leftovers: yesterdayLeftovers(day.tasks, today.value),
      worstDay: daysSinceWorstDay(journal, today.value),
      favorites: favoriteBuckets(buckets, vaultItems),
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
  await brain.saveTask(cancelTask(task))
  undoable.offer(messages.undo.cancelled(task.title), () => brain.saveTask(task), place)
}
</script>
