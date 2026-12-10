<template>
  <!-- SPEC §5 Dashboard Up next: one suggestion at a time, never a list, in the shared carousel (SPEC §2 Carousels). -->
  <section :class="card" data-testid="up-next" aria-labelledby="up-next-heading">
    <!-- The mouse anywhere in the card above the line before its buttons shows the carousel's arrows (padding included);
         they sit at the card's edges, centred up and down on the suggestion and its "1 of 2". -->
    <div class="group/carousel -mx-5 -mt-5 -mb-3 flex flex-col gap-3 px-5 pt-5 pb-3">
      <h2 id="up-next-heading" class="text-lg font-semibold">{{ u.heading }}</h2>
      <!-- SPEC §2 Undo in place: the next suggestion takes the deleted task's place, so its Undo shows above it. -->
      <UndoLine v-for="l in undoable.ownLines()" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
      <!-- The arrows sit at the card's edges, so the suggestion leaves room for them on a computer. -->
      <ArrowCarousel
        :index="index"
        :count="suggestions.length"
        :label="u.heading"
        :dot-label="u.showSuggestion"
        test-prefix="up-next"
        prev-class="-left-3"
        next-class="-right-3"
        centre-on-all
        @update:index="show"
      >
        <div class="flex min-w-0 flex-col gap-1" :class="suggestions.length > 1 ? 'md:px-12' : ''" aria-live="polite">
          <p v-if="reason" class="text-sm text-muted" data-testid="up-next-reason">{{ reason }}</p>
          <!-- Tapping the title opens the item's editor; Orphans, the journal and "cleared the decks" have none. -->
          <RouterLink v-if="link" :to="linkTo(link)" class="self-start font-semibold underline-offset-4 hover:underline [overflow-wrap:anywhere]" data-testid="up-next-title">
            {{ title }}
          </RouterLink>
          <p v-else class="font-semibold [overflow-wrap:anywhere]" data-testid="up-next-title">{{ title }}</p>
          <p v-if="parent" class="text-xs text-muted [overflow-wrap:anywhere]" data-testid="up-next-parent">{{ parent }}</p>
        </div>
      </ArrowCarousel>
    </div>
    <div :class="cardActions">
      <!-- A task carried over 3+ times: the question where the buttons go, and a red trash can to delete it. -->
      <div v-if="current?.kind === 'stuck_task'" class="flex w-full items-center gap-1">
        <p class="text-sm text-muted" data-testid="up-next-stuck">{{ u.stuck(current.times) }}</p>
        <RowDelete :label="u.deleteStuck(current.title)" danger @click="deleteStuck" />
      </div>
      <AppButton v-else kind="primarySmall" data-testid="up-next-do" @click="doIt">{{ action }}</AppButton>
    </div>
    <ConfirmTaskDelete ref="confirmDelete" @confirm="(id) => brain.deleteTask(id)" />
    <ConfirmCompleteParent ref="confirmComplete" @confirm="(t) => brain.completeTask(t.id)" />
  </section>
</template>

<script setup lang="ts">
import AppButton from '@/components/AppButton.vue'
import { linkTo } from '@/router/links'
// SPEC §5 Dashboard Up next: the first thing worth doing now (see upNext.ts for the order). The main button does it
// here where it can, otherwise opens the right page; the carousel's arrows, dots, swipes and keys step through the rest.
import { readDayData } from '@/journal/dayData'
import { useDeviceQuery, findRow } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { readTables } from '@/sync/db'
import { useBrainStore } from '@/stores/brain'
import { useProfileStore } from '@/stores/profile'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { useNow } from '@/composables/useNow'
import { useToday } from '@/composables/useToday'
import { suggestionLink, upNext, type Suggestion } from '@/dashboard/upNext'
import { suggestionReason, suggestionTitle } from '@/dashboard/upNextText'
import { messages } from '@/messages'
import ArrowCarousel from '@/components/ArrowCarousel.vue'
import RowDelete from '@/components/RowDelete.vue'
import ConfirmTaskDelete from '@/tasks/components/ConfirmTaskDelete.vue'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import { card, cardActions } from '@/ui/styles'

const m = messages.dashboard
const u = m.upNext
const brain = useBrainStore()
const undoable = useUndoInPlace()
const router = useRouter()
const now = useNow()
const { today, timeZone } = useToday()

// My journal reminder time, when the server answers (offline: 7 pm).
const journalTime = ref<string | null>(null)
void useProfileStore()
  .load()
  .then((p) => {
    journalTime.value = p?.evening_reminder_time ?? null
  })

const suggestions = useDeviceQuery<Suggestion[]>(
  async (db, me) => {
    const day = await readDayData(db)
    const rest = await readTables(db, { events: 'events', invites: 'event_invites', inbox: 'inbox', journal: 'journal_entries' })
    return upNext({ ...day, ...rest, me }, now.value, timeZone.value, journalTime.value)
  },
  [],
  [now, today, journalTime],
)

// It opens on the first suggestion and follows the list's order until I press Prev or Next (rows load a moment after
// the page opens). From then on the one shown is kept by key, so it stays put when the list around it changes; once
// it's done (or no longer applies) the one now in its place shows, or the last one past the end.
const index = ref(0)
const shownKey = ref<string | null>(null)
const browsed = ref(false)
watch(suggestions, (list) => {
  const at = browsed.value && shownKey.value ? list.findIndex((s) => s.key === shownKey.value) : -1
  index.value = at >= 0 ? at : browsed.value ? Math.max(0, Math.min(index.value, list.length - 1)) : 0
  shownKey.value = list[index.value]?.key ?? null
})
const current = computed<Suggestion | null>(() => suggestions.value[index.value] ?? null)
function show(i: number) {
  browsed.value = true
  index.value = Math.max(0, Math.min(i, suggestions.value.length - 1))
  shownKey.value = suggestions.value[index.value]?.key ?? null
}
const title = computed(() => suggestionTitle(current.value))
const link = computed(() => suggestionLink(current.value))
const parent = computed(() => {
  const s = current.value
  return s && (s.kind === 'task' || s.kind === 'stuck_task' || s.kind === 'priority_task') ? (s.parent ?? null) : null
})
// A stuck task's question goes at the bottom, with its trash can.
const reason = computed(() => (current.value?.kind === 'stuck_task' ? '' : suggestionReason(current.value, timeZone.value)))
const action = computed(() => {
  const s = current.value
  if (!s) return u.pickQuest
  if (s.kind === 'routine') return s.started ? u.carryOn : u.startRoutine
  if (s.kind === 'event') return u.openEvent
  if (s.kind === 'orphans') return u.sortThem
  if (s.kind === 'journal') return u.write
  return u.doIt
})

async function doIt() {
  const s = current.value
  if (!s) return router.push({ name: 'quests' })
  switch (s.kind) {
    case 'priority_habit':
    case 'habit': {
      const habit = await findRow('habits', s.id)
      if (habit) await brain.completeHabit(habit)
      return
    }
    case 'priority_task':
      return brain.completePriority({ kind: 'task', id: s.id, title: s.title, description: null, date: s.date })
    case 'task': {
      // A Parent Task with open steps asks first (SPEC §5 Tasks, Sub-tasks).
      const task = await findRow('tasks', s.id)
      if (task) await confirmComplete.value?.ask(task, () => brain.completeTask(s.id))
      return
    }
    case 'routine':
      return router.push({ name: 'routine-run', params: { id: s.id } })
    case 'event':
      return router.push(linkTo({ kind: 'event', id: s.id, date: s.date }))
    case 'orphans':
      return router.push({ name: 'inbox' })
    case 'journal':
      return router.push({ name: 'journal' })
  }
}

// A task carried over 3+ times: the trash can asks first, like every task delete (SPEC §5 Dashboard, §2).
const confirmDelete = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
function deleteStuck() {
  const s = current.value
  if (s?.kind === 'stuck_task') confirmDelete.value?.open(s)
}
</script>
