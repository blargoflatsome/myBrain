<template>
  <!-- A real window (showModal), so it sits above any other open window. It only goes when I act on it: no Escape,
       no click outside (closedby="none", and cancel is stopped for browsers without closedby). -->
  <AppDialog
    ref="dialog"
    size="full"
    :open="!!current"
    closedby="none"
    role="alertdialog"
    :aria-label="m.overlayLabel"
    data-testid="priority-reminder"
    @cancel.prevent
    @close="onClose"
  >
    <!-- Centred when it fits; a very long title starts at the top and scrolls, never running off the screen. -->
    <div v-if="current" :class="[fullCentre, 'gap-8 text-center']">
      <div class="flex max-w-md flex-col gap-3 pt-6">
        <p class="text-sm font-semibold text-carried"><AppIcon name="alert" class="mr-1" />{{ m.eyebrow }}</p>
        <h2 class="text-4xl font-bold break-words" data-testid="priority-title">{{ current.title }}</h2>
        <RichNotes :value="current.description" class="text-lg text-muted" />
        <p v-if="due.length > 1" class="text-sm text-muted">{{ m.more(due.length - 1) }}</p>
      </div>
      <div class="flex w-full max-w-md flex-col gap-4">
        <SlideToComplete :key="`${current.id}-${slider}`" :label="m.slide" :hint="m.slideHint" @complete="act('complete')" />
        <div class="grid grid-cols-2 gap-3">
          <AppButton kind="secondary" @click="act('snooze')">{{ m.snooze }}</AppButton>
          <AppButton kind="secondary" @click="act('cancel')">{{ m.cancel }}</AppButton>
        </div>
      </div>
      <p class="max-w-md pb-6 text-xs text-muted">{{ m.reliability }}</p>
    </div>
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5: full-screen reminder for due priority habits and tasks. Stays until slide to complete, Snooze or Cancel.
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { useRows } from '@/sync/useRows'
import { useNow } from '@/composables/useNow'
import AppIcon from '@/components/AppIcon.vue'
import { computed, nextTick, ref } from 'vue'
import SlideToComplete from '@/reminders/components/SlideToComplete.vue'
import RichNotes from '@/components/RichNotes.vue'
import { useBrainStore } from '@/stores/brain'
import { duePriorities, type DuePriority } from '@/reminders/priority'
import { deviceTimeZone, todayIn } from '@/time/days'
import { messages } from '@/messages'
import { fullCentre } from '@/ui/styles'

const brain = useBrainStore()
const m = messages.priority

// Re-check every 20 seconds so a reminder appears on time and a snooze comes back.
const now = useNow(20_000)
const today = computed(() => todayIn(deviceTimeZone(), now.value))

const habits = useRows('habits')
const tasks = useRows('tasks')
// Only today's logs and snoozes matter here, so the whole history isn't kept in memory.
const habitLogs = useRows((db) => db.habit_logs.where('date').equals(today.value).toArray(), [today])
const states = useRows((db) => db.reminder_state.where('date').equals(today.value).toArray(), [today])
const pauses = useRows('habit_pauses')

const due = computed(() =>
  duePriorities(habits.value, habitLogs.value, tasks.value, states.value, now.value, deviceTimeZone(), pauses.value),
)
const current = computed<DuePriority | undefined>(() => due.value[0])
const slider = ref(0)

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
// A browser can still close it (a second Escape with no tap in between): open it again while something is due.
function onClose() {
  void nextTick(() => {
    if (current.value && dialog.value && !dialog.value.open) dialog.value.showModal()
  })
}

async function act(kind: 'complete' | 'snooze' | 'cancel') {
  const item = current.value
  if (!item) return
  if (kind === 'complete') await brain.completePriority(item)
  else if (kind === 'snooze') await brain.snoozePriority(item)
  else await brain.cancelPriority(item)
  slider.value++
  now.value = new Date()
}
</script>
