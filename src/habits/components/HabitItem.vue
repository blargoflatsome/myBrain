<template>
  <li v-if="due" class="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3" :data-testid="`habit-${habit.id}`">
    <div class="flex items-start gap-3">
      <CheckCircle
        :on="status === 'completed'"
        :muted="status === 'missed'"
        :label="status === 'completed' ? m.undo(habit.title) : m.complete(habit.title)"
        :disabled="status === 'missed'"
        data-testid="habit-toggle"
        @click="emit('toggle')"
      >
        <!-- SPEC §5 Celebrations: the ring fills around the habit as it's done. -->
        <svg v-if="justDone" aria-hidden="true" viewBox="0 0 36 36" class="celebrate-ring pointer-events-none absolute -inset-1.5 size-11 -rotate-90" data-testid="habit-ring">
          <circle cx="18" cy="18" r="16" fill="none" stroke="var(--done)" stroke-width="3" stroke-linecap="round" />
        </svg>
      </CheckCircle>
      <AppButton kind="bare" class="flex min-w-0 flex-1 flex-col items-start gap-1 text-left" @click="emit('edit')">
        <span class="text-base break-words" :class="status === 'completed' ? 'text-muted' : ''">{{ habit.title }}</span>
        <span class="flex flex-wrap gap-x-3 text-xs text-muted" data-testid="habit-meta">
          <span data-testid="habit-status">{{
            status === 'completed' ? m.doneToday : status === 'missed' ? m.missedToday : status === 'paused' ? m.pausedToday : dueText
          }}</span>
          <span data-testid="habit-streak" :class="{ 'celebrate-bounce': justDone }"><AppIcon name="flame" class="mr-1" />{{ m.streak(streak.current) }}</span>
          <span data-testid="habit-best">{{ m.best(streak.best) }}</span>
          <span v-if="keptLine" data-testid="habit-kept">{{ keptLine }}</span>
          <span v-if="habit.is_priority" class="text-carried"><AppIcon name="alert" class="mr-1" />{{ m.priorityBadge }}</span>
        </span>
      </AppButton>
      <RowDelete :label="m.deleteLabel(habit.title)" @click="emit('delete')" />
    </div>
    <p v-if="status === 'missed'" class="text-sm text-muted">{{ m.missedNote }}</p>
    <p v-if="celebrated" class="text-sm font-medium text-accent-foreground" role="status">{{ m.newBest }}</p>
  </li>
  <li v-else class="flex items-start gap-1 rounded-2xl border border-line bg-surface p-3 pr-1">
    <AppButton kind="bare" class="flex min-w-0 flex-1 flex-col items-start gap-1 text-left" @click="emit('edit')">
      <span>{{ habit.title }}</span>
      <span class="flex gap-3 text-xs text-muted">
        <span>{{ habit.weekdays.map((d) => m.weekdayNames[d]).join(' ') }}</span>
        <span><AppIcon name="flame" class="mr-1" />{{ m.streak(streak.current) }}</span>
        <span>{{ m.best(streak.best) }}</span>
        <span v-if="keptLine">{{ keptLine }}</span>
      </span>
    </AppButton>
    <RowDelete :label="m.deleteLabel(habit.title)" @click="emit('delete')" />
  </li>
</template>

<script setup lang="ts">
// SPEC §5 Habits: one habit's row on the Habits page. Due today it has its check-in, timer and streaks; otherwise its
// days and streaks. Shared by the Today and Not today sections and the tag sections (SPEC §2 Tags on every list).
import AppButton from '@/components/AppButton.vue'
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import CheckCircle from '@/components/CheckCircle.vue'
import RowDelete from '@/components/RowDelete.vue'
import { messages } from '@/messages'
import { onBestStreak, type DayStatus } from '@/habits/rules'
import type { HabitRow } from '@/sync/types'

const props = defineProps<{
  habit: HabitRow
  due: boolean
  status: DayStatus
  streak: { current: number; best: number }
  kept: { kept: number; total: number }
  dueText: string
  justDone: boolean
  celebrated: boolean
}>()
const emit = defineEmits<{ toggle: []; edit: []; delete: [] }>()
const m = messages.habits

// "You are on your best streak!" while on it, else "Kept N of the last M" once there is one (SPEC §5 Habits).
const keptLine = computed(() =>
  onBestStreak(props.streak) ? m.onBestStreak : props.kept.total ? m.keptLately(props.kept.kept, props.kept.total) : '',
)
</script>
