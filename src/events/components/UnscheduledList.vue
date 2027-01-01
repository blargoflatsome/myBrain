<template>
  <section
    :aria-label="m.heading"
    class="flex flex-col gap-2 border-line bg-surface p-3"
    :class="beside
      ? 'sticky top-[calc(5rem+var(--status-bar))] max-h-[calc(100dvh-7rem)] w-64 shrink-0 rounded-2xl border'
      : ['sticky bottom-[calc(3.5rem+var(--home-bar))] z-[25] -mx-5 rounded-t-2xl border-t shadow-lg transition-transform side-menu:bottom-0 md:-mx-8', dragging || away ? 'pointer-events-none translate-y-[200%]' : '']"
    data-testid="unscheduled"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 class="font-semibold">{{ m.heading }}</h2>
      <p v-if="!beside" class="min-w-0 flex-1 text-xs text-muted">{{ hint }}</p>
      <AppButton kind="icon" class="-my-2 -mr-1" :aria-label="m.close" @click="emit('close')"><AppIcon name="close" size="size-5" /></AppButton>
    </div>
    <p v-if="beside" class="text-xs text-muted">{{ hint }}</p>
    <ul ref="list" class="min-h-0 gap-2 overflow-auto overscroll-contain" :class="[!tasks.length ? 'hidden' : beside ? 'flex flex-col' : 'grid auto-cols-[min(11rem,45%)] grid-flow-col grid-rows-2']">
      <li v-for="t in tasks" :key="t.id" class="rounded-xl border border-line bg-bg select-none [-webkit-touch-callout:none]" :data-task-id="t.id" data-testid="unscheduled-task">
        <AppButton
          kind="bare"
          class="flex min-h-11 w-full cursor-grab items-center gap-2 px-3 text-left text-sm"
          :class="beside ? 'py-2' : 'py-0.5'"
          @pointerdown="dragged = false"
          @click="dragged || emit('open', t)"
        >
          <span class="size-2 shrink-0 rounded-full" :class="priorityDot[priorityKey(t.priority ?? DEFAULT_PRIORITY)]" aria-hidden="true" />
          <span class="flex min-w-0 flex-col" :class="beside ? 'gap-1' : ''">
            <span class="[overflow-wrap:anywhere]" :class="beside ? '' : 'line-clamp-1'">{{ t.title }}<span class="sr-only">, {{ messages.tasks.priority[priorityKey(t.priority ?? DEFAULT_PRIORITY)] }}</span></span>
            <TaskDeadline :task="t" :today="today" />
          </span>
        </AppButton>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Calendar, Unscheduled: open tasks with no day, to drag onto one (or tap, to pick a date). Beside the calendar
// where there's room; on a phone it's two short rows that scroll sideways, right under the calendar and never below the
// bottom of the screen, and it slides away while I'm dragging.
import { Draggable } from '@fullcalendar/vue3/interaction'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import TaskDeadline from '@/tasks/components/TaskDeadline.vue'
import { DEFAULT_PRIORITY, priorityKey } from '@/tasks/rules'
import type { TaskRow } from '@/sync/types'
import { messages } from '@/messages'
import { priorityDot } from '@/ui/styles'

const props = defineProps<{ tasks: TaskRow[]; today: string; beside: boolean; /** Out of the way: something on the calendar is being dragged. */ away?: boolean }>()
const emit = defineEmits<{ open: [task: TaskRow]; close: [] }>()
const m = messages.calendar.unscheduled
const touch = window.matchMedia('(pointer: coarse)').matches
const hint = computed(() => (!props.tasks.length ? m.empty : touch ? m.hintTouch : m.hint))

const list = ref<HTMLElement | null>(null)
// Hidden, never removed, while dragging: a touch keeps reporting to the row it started on.
const dragging = ref(false)
/** The press that's ending was a drag, so it doesn't also open the task. */
const dragged = ref(false)
let draggable: Draggable | undefined
onMounted(() => {
  draggable = new Draggable(list.value!, {
    itemSelector: '[data-task-id]',
    longPressDelay: 500,
    // The page moves the task itself; the calendar only shows where it would land.
    eventData: (el) => ({ create: false, title: props.tasks.find((t) => t.id === el.dataset.taskId)?.title ?? '' }),
  })
  draggable.dragging.emitter.on('dragstart', () => (dragging.value = dragged.value = true))
  draggable.dragging.emitter.on('dragend', () => (dragging.value = false))
})
onBeforeUnmount(() => draggable?.destroy())
</script>
