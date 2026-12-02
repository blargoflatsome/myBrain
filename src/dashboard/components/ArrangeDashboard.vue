<template>
  <dialog ref="dialog" :class="dialogBox" :aria-label="m.arrangeHeading" data-testid="arrange-dashboard" @close="isOpen = false">
    <div v-if="isOpen" class="flex flex-col gap-4 p-5">
      <h2 class="pr-10 text-lg font-semibold">{{ m.arrangeHeading }}</h2>
      <p class="-mt-2 text-sm text-muted">{{ m.arrangeHint }}</p>
      <!-- One polite announcement per move, naming the part and where it went (not a live list). -->
      <p class="sr-only" role="status" data-testid="arrange-status">{{ moved }}</p>
      <ol ref="list" class="flex flex-col gap-2">
        <li v-for="(p, i) in store.layout" :key="p.id" class="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2" :data-testid="`arrange-${p.id}`">
          <button
            type="button"
            class="drag-handle flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-xl text-muted active:cursor-grabbing"
            :aria-label="messages.routines.editor.drag(name(p.id))"
            :data-handle="p.id"
            :aria-expanded="moving === p.id"
            @keydown="moveByKey($event, i)"
            @click="moving = moving === p.id ? null : p.id"
          >
            <span aria-hidden="true">⠿</span>
          </button>
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="font-medium">{{ name(p.id) }}</span>
              <span class="text-xs text-muted">{{ m.widgets[p.id].about }}</span>
            </span>
            <!-- A native switch where the browser has one (Safari), a checkbox announced as a switch elsewhere. -->
            <input type="checkbox" switch role="switch" :class="checkbox" :checked="!p.hidden" :aria-label="m.show(name(p.id))" @change="toggle(p.id, ($event.target as HTMLInputElement).checked)">
          </label>
          <div v-if="moving === p.id" class="flex w-full gap-2 pl-12" role="group" :aria-label="messages.routines.editor.moveGroup(name(p.id))">
            <button type="button" :class="[smallButton, 'flex-1']" :disabled="i === 0" :data-move="p.id" :data-step="-1" @click="moveByButton(i, -1)">↑ {{ messages.moveUp }}</button>
            <button type="button" :class="[smallButton, 'flex-1']" :disabled="i === store.layout.length - 1" :data-move="p.id" :data-step="1" @click="moveByButton(i, 1)">↓ {{ messages.moveDown }}</button>
          </div>
        </li>
      </ol>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UndoLine v-for="l in undoable.ownLines('reset')" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
        <button v-if="!undoable.ownLines('reset').length" type="button" :class="smallButton" data-testid="arrange-reset" @click="reset">{{ m.resetLayout }}</button>
        <button type="button" :class="secondaryButton" @click="dialog?.close()">{{ m.done }}</button>
      </div>
    </div>
    <CloseX @click="dialog?.close()" />
  </dialog>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, Widgets: the Arrange window. Each part of the Dashboard with its drag handle (arrow keys and Move
// up / Move down too, SPEC §2 Sort by dragging) and a Show switch. Changes apply at once, behind the window.
import { nextTick, ref } from 'vue'
import CloseX from '@/components/CloseX.vue'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { arrowStep, useDragSort } from '@/composables/useDragSort'
import { useDashboardStore } from '@/stores/dashboard'
import { defaultLayout, moveWidget, showWidget, type WidgetId } from '@/dashboard/widgets'
import { messages } from '@/messages'
import { checkbox, dialogBox, secondaryButton, smallButton } from '@/ui/styles'

const m = messages.dashboard
const store = useDashboardStore()
const dialog = ref<HTMLDialogElement | null>(null)
const list = ref<HTMLOListElement | null>(null)
const moving = ref<WidgetId | null>(null)
const name = (id: WidgetId) => m.widgets[id].name

const moved = ref('')
function reorder(from: number, to: number) {
  const next = moveWidget(store.layout, from, to)
  if (next === store.layout) return
  void store.set(next)
  moved.value = ''
  const id = next[to]!.id
  // Set after a beat, so the handle's own focus announcement doesn't swallow it.
  setTimeout(() => (moved.value = m.moved(name(id), to + 1, next.length)), 300)
}
useDragSort(list, reorder)
async function moveByKey(event: KeyboardEvent, i: number) {
  const step = arrowStep(event)
  if (!step) return
  event.preventDefault()
  const id = store.layout[i]?.id
  reorder(i, i + step)
  await nextTick()
  const handle = list.value?.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)
  handle?.closest('li')?.scrollIntoView({ block: 'nearest' })
  handle?.focus({ preventScroll: true })
}
async function moveByButton(i: number, step: -1 | 1) {
  const id = store.layout[i]?.id
  reorder(i, i + step)
  await nextTick()
  const next = list.value?.querySelector<HTMLButtonElement>(`[data-move="${id}"][data-step="${step}"]`)
  ;(next && !next.disabled ? next : list.value?.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`))?.focus()
}
function toggle(id: WidgetId, shown: boolean) {
  void store.set(showWidget(store.layout, id, shown))
}
// Reset leaves its Undo where the button was (SPEC §2 Undo in place).
const undoable = useUndoInPlace()
function reset() {
  const before = store.layout
  void store.set(defaultLayout())
  undoable.offer(m.resetDone, async () => void store.set(before), { list: 'reset' })
}

// Built only while open (CODING_STANDARDS §10).
const isOpen = ref(false)
defineExpose({
  open: async () => {
    isOpen.value = true
    await nextTick()
    dialog.value?.showModal()
  },
})
</script>
