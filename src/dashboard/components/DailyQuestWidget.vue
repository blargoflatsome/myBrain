<template>
  <section :class="card" data-testid="dash-daily-quest" aria-labelledby="dash-daily-quest-heading">
    <h2 id="dash-daily-quest-heading" class="text-lg font-semibold">{{ m.heading }}</h2>
    <UndoLine v-for="l in undoable.ownLines('daily-quest')" :key="l.key" :line="l" tag="p" in-box class="!pl-0" @undo="(el) => undoable.run(l, el)" />
    <template v-if="shown?.state === 'open'">
      <template v-if="shown.kind === 'quest'">
        <p class="text-lg font-semibold [overflow-wrap:anywhere]" data-testid="daily-quest-title">{{ shown.quest.title }}</p>
        <RichNotes :value="shown.quest.details" />
      </template>
      <template v-else>
        <p v-if="shown.kind === 'sub_task' && shown.parentTitle" class="text-sm text-muted [overflow-wrap:anywhere]">{{ q.stepOf(shown.parentTitle) }}</p>
        <p class="text-lg font-semibold [overflow-wrap:anywhere]" data-testid="daily-quest-title">{{ shown.task.title }}</p>
        <p v-if="shown.kind === 'sub_task'" class="text-sm text-muted" data-testid="daily-quest-step">{{ m.stepLine }}</p>
        <RichNotes :value="shown.task.notes" />
      </template>
      <div :class="cardActions">
        <AppButton kind="primarySmall" data-testid="daily-quest-done" @click="done(shown)">{{ m.done }}</AppButton>
      </div>
    </template>
    <p v-else-if="shown?.state === 'blocked'" class="text-muted" data-testid="daily-quest-blocked-line">{{ m.blockedLine(shown.title) }}</p>
    <p v-else-if="shown" class="text-muted" data-testid="daily-quest-done-line">{{ m.doneLine(shown.title) }}</p>
    <template v-else-if="poolEmpty">
      <p class="text-muted">{{ m.emptyLine }}</p>
      <div :class="cardActions">
        <AppButton :to="{ name: 'quests', query: { new: '1' } }" kind="small" data-testid="daily-quest-create">{{ m.create }}</AppButton>
      </div>
    </template>
    <ConfirmCompleteParent ref="confirmComplete" @confirm="(t) => brain.completeTask(t.id)" />
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, Daily Quest: one pick for the day (a quest, or a task or sub-task with Include in Quests), the same
// on every device. The first device to need it makes it; Done crosses it off, and there is no re-roll.
import AppButton from '@/components/AppButton.vue'
import { computed, ref, watch } from 'vue'
import { useDeviceQuery, useRows } from '@/sync/useRows'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { dailyQuestId, dailyShown, type DailyShown } from '@/quests/daily'
import { pickFromDraw, tasksInDraw } from '@/quests/picker'
import UndoLine from '@/components/UndoLine.vue'
import RichNotes from '@/components/RichNotes.vue'
import ConfirmCompleteParent from '@/tasks/components/ConfirmCompleteParent.vue'
import { messages } from '@/messages'
import { card, cardActions } from '@/ui/styles'

const m = messages.dashboard.dailyQuest
const q = messages.quests
const brain = useBrainStore()
const { today, timeZone } = useToday()
const picks = useRows('daily_quests')
const quests = useRows('quests', [], { includeDeleted: true })
const tasks = useRows('tasks', [], { includeDeleted: true })

const row = computed(() => picks.value.find((p) => p.id === dailyQuestId(brain.userId ?? '', today.value)) ?? null)
const shown = computed<DailyShown | null>(() => (row.value ? dailyShown(row.value, quests.value, tasks.value, timeZone.value) : null))
const poolEmpty = computed(() => !row.value && !pickFromDraw(quests.value.filter((x) => !x.deleted_at), tasksInDraw(tasks.value, today.value)))

// The pick waits for this device to have the day's rows, so it never writes over one another device made.
const downloaded = useDeviceQuery(async (db) => (await Promise.all(['daily_quests', 'quests', 'tasks'].map((t) => db.meta.get(`downloaded:${t}`)))).every(Boolean), false)

// Made the first time a device needs it that day, and again when I add a quest to an empty pool (SPEC §5 Dashboard).
watch(
  [today, downloaded, () => (row.value ? 1 : 0), () => quests.value.length, () => tasks.value.length, () => brain.userId],
  () => {
    if (!row.value) void brain.ensureDailyQuest(today.value)
  },
  { immediate: true },
)

const undoable = useUndoInPlace()
const confirmComplete = ref<InstanceType<typeof ConfirmCompleteParent> | null>(null)
async function done(s: Extract<DailyShown, { state: 'open' }>) {
  if (s.kind === 'quest') {
    const before = { ...s.quest }
    // Doing it counts as a pick of the quest; being picked for the day didn't (SPEC §5 Dashboard, Daily Quest).
    await brain.pickQuest(s.quest.id)
    const logId = await brain.finishQuest(s.quest)
    undoable.offer(messages.undo.questDone(before.title), () => brain.unfinishQuest(before, logId), { list: 'daily-quest' })
    return
  }
  await confirmComplete.value?.ask(s.task, () => brain.completeTask(s.task.id))
}
</script>
