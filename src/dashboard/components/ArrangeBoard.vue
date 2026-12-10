<template>
  <section class="flex flex-col gap-4" data-testid="arrange-dashboard" :aria-label="m.arrangeHeading">
    <p class="text-sm text-muted">{{ m.arrangeHint }}</p>
    <!-- One polite announcement per move, naming the part and where it went (not a live list). -->
    <p class="sr-only" role="status" data-testid="arrange-status">{{ said }}</p>
    <ol ref="list" class="flex flex-col gap-3">
      <template v-for="(row, r) in rows" :key="row.map((p) => p.id).join('|')">
        <!-- The drop grid (pointer only; the handle's buttons do the same): a New row bar above this row. -->
        <li v-if="barAt(r)" aria-hidden="true">
          <div :class="zoneClass(barAt(r)!)" class="h-11 w-full" :data-zone="barAt(r)!.key" :data-testid="`zone-${barAt(r)!.key}`">{{ zoneText(barAt(r)!, m.zoneRow) }}</div>
        </li>
        <li class="flex flex-col gap-2" data-testid="arrange-row">
          <div class="flex gap-3">
            <div
              v-for="p in row"
              :key="p.id"
              class="@container relative flex min-w-0 flex-1 flex-col gap-1 rounded-xl border p-2"
              :class="isDragged(p.id) ? 'border-2 border-dashed border-line [&>*]:invisible' : p.hidden ? 'border-dashed border-line' : 'border-line bg-surface'"
              :data-tile="p.id"
              :data-testid="`arrange-${p.id}`"
            >
              <div class="flex items-center justify-between gap-1">
                <button
                  type="button"
                  class="drag-handle flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-xl text-muted select-none [-webkit-user-select:none] hover:bg-line/40 focus-visible:bg-line/40 active:cursor-grabbing"
                  :aria-label="messages.routines.editor.drag(name(p.id))"
                  :aria-expanded="moving === p.id"
                  :data-handle="p.id"
                  @pointerdown="grab($event, p.id)"
                  @keydown="onKey($event, p.id)"
                  @click="tap(p.id)"
                >
                  <span aria-hidden="true">⠿</span>
                </button>
                <!-- A native switch where the browser has one (Safari), a checkbox announced as a switch elsewhere. -->
                <input type="checkbox" switch role="switch" :class="[checkbox, 'm-3']" :checked="!p.hidden" :aria-label="m.show(name(p.id))" @change="toggle(p.id, ($event.target as HTMLInputElement).checked)">
              </div>
              <span class="font-medium break-words" :class="p.hidden ? 'text-muted' : ''">{{ name(p.id) }}</span>
              <span v-if="p.hidden" class="text-xs text-muted">{{ m.hiddenTile }}</span>
              <span v-else class="hidden text-xs text-muted @[14rem]:block">{{ m.widgets[p.id].about }}</span>
              <!-- Left and Right halves over a tile alone in its row: drop here to sit beside it. -->
              <div v-if="sidesOf(p.id).length" class="absolute inset-0 flex gap-1 rounded-xl bg-bg/85 p-1" aria-hidden="true">
                <div v-for="z in sidesOf(p.id)" :key="z.key" :class="zoneClass(z)" class="flex-1" :data-zone="z.key" :data-testid="`zone-${z.key}`">
                  {{ zoneText(z, z.side === 'left' ? m.zoneLeft : m.zoneRight) }}
                </div>
              </div>
            </div>
          </div>
          <!-- Tapping a handle: moving without dragging (SPEC §2 Sort by dragging, WCAG 2.5.7). -->
          <div v-if="moving && row.some((p) => p.id === moving)" class="flex flex-wrap gap-2" role="group" :aria-label="messages.routines.editor.moveGroup(name(moving))">
            <AppButton v-for="b in moveButtons(moving)" :key="b.action" kind="small" class="flex-1" :disabled="!b.can" :data-move="moving" :data-action="b.action" @click="moveBy(moving, b.action)">
              {{ b.label }}
            </AppButton>
          </div>
        </li>
      </template>
      <li v-if="barAt(rows.length)" aria-hidden="true">
        <div :class="zoneClass(barAt(rows.length)!)" class="h-11 w-full" :data-zone="barAt(rows.length)!.key" :data-testid="`zone-${barAt(rows.length)!.key}`">{{ zoneText(barAt(rows.length)!, m.zoneRow) }}</div>
      </li>
    </ol>
    <!-- The tile being dragged, following the pointer (a picture of it: the list keeps its place). -->
    <div
      v-if="drag?.started"
      class="pointer-events-none fixed z-50 flex scale-[1.02] items-center gap-2 rounded-xl border border-line bg-surface p-2 shadow-lg"
      :style="{ left: `${drag.x - drag.offsetX}px`, top: `${drag.y - drag.offsetY}px`, width: `${drag.width}px` }"
      aria-hidden="true"
    >
      <span class="flex size-11 shrink-0 items-center justify-center text-xl text-muted">⠿</span>
      <span class="min-w-0 font-medium break-words">{{ name(drag.id) }}</span>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <UndoLine v-for="l in undoable.ownLines('reset')" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
      <AppButton v-if="!undoable.ownLines('reset').length" kind="small" data-testid="arrange-reset" @click="reset">{{ m.resetLayout }}</AppButton>
    </div>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Dashboard, Widgets, Arrange: the Dashboard as tiles in its rows and pairs. While a tile is dragged by its
// handle, a drop grid shows every place it can go (New row bars, Left / Right halves); each drop is saved at once.
// Arrow keys and the handle's buttons do the same without dragging (SPEC §2 Sort by dragging).
import AppButton from '@/components/AppButton.vue'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { arrowStep } from '@/composables/useDragSort'
import { useDashboardStore } from '@/stores/dashboard'
import {
  defaultLayout,
  dropWidget,
  dropZones,
  layoutRows,
  moveWidget,
  ownRow,
  putBeside,
  showWidget,
  type DashboardLayout,
  type DropZone,
  type WidgetId,
} from '@/dashboard/widgets'
import { messages } from '@/messages'
import { checkbox } from '@/ui/styles'

const m = messages.dashboard
const store = useDashboardStore()
const rows = computed(() => layoutRows(store.layout))
const list = ref<HTMLOListElement | null>(null)
const name = (id: WidgetId) => m.widgets[id].name

// Saying where a part went, after a beat so the handle's own focus announcement doesn't swallow it.
const said = ref('')
let sayTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string) {
  said.value = ''
  clearTimeout(sayTimer)
  sayTimer = setTimeout(() => (said.value = text), 300)
}
function sayWhere(layout: DashboardLayout, id: WidgetId) {
  const all = layoutRows(layout)
  const r = all.findIndex((row) => row.some((p) => p.id === id))
  const partner = all[r]!.find((p) => p.id !== id)
  say(partner ? m.movedBeside(name(id), name(partner.id)) : m.moved(name(id), r + 1, all.length))
}

/** Use a new layout (saved at once), say where the part went and keep focus on what was pressed. */
async function apply(next: DashboardLayout, id: WidgetId, focus: string) {
  if (next === store.layout) return
  void store.set(next)
  sayWhere(next, id)
  await nextTick()
  const el = list.value?.querySelector<HTMLButtonElement>(focus)
  const target = el && !el.disabled ? el : list.value?.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)
  target?.closest('[data-tile]')?.scrollIntoView({ block: 'nearest' })
  target?.focus({ preventScroll: true })
}

// Without dragging: arrow keys on the handle, or the buttons a tap on it shows.
const moving = ref<WidgetId | null>(null)
type Action = 'up' | 'down' | 'left' | 'right' | 'own'
const actions: Record<Action, (l: DashboardLayout, id: WidgetId) => DashboardLayout> = {
  up: (l, id) => moveWidget(l, id, -1),
  down: (l, id) => moveWidget(l, id, 1),
  left: (l, id) => putBeside(l, id, 'left'),
  right: (l, id) => putBeside(l, id, 'right'),
  own: ownRow,
}
function moveButtons(id: WidgetId) {
  const l = store.layout
  const paired = rows.value.some((row) => row.length === 2 && row.some((p) => p.id === id))
  const beside = putBeside(l, id, 'right') !== l
  return [
    { action: 'up' as const, label: `↑ ${messages.moveUp}`, can: moveWidget(l, id, -1) !== l },
    { action: 'down' as const, label: `↓ ${messages.moveDown}`, can: moveWidget(l, id, 1) !== l },
    ...(beside ? [{ action: 'left' as const, label: m.putLeft, can: true }, { action: 'right' as const, label: m.putRight, can: true }] : []),
    ...(paired ? [{ action: 'own' as const, label: m.ownRow, can: true }] : []),
  ]
}
function moveBy(id: WidgetId, action: Action) {
  void apply(actions[action](store.layout, id), id, `[data-move="${id}"][data-action="${action}"]`)
}
function onKey(event: KeyboardEvent, id: WidgetId) {
  const step = arrowStep(event)
  if (!step || drag.value) return
  event.preventDefault()
  void apply(moveWidget(store.layout, id, step), id, `[data-handle="${id}"]`)
}

// Dragging: a picture of the tile follows the pointer (one pointer, captured by the list once it moves so it survives
// the grid appearing), the drop grid shows every place it can go, and the zone under the pointer fills in. The layout changes
// once, on release over a zone; anywhere else it stays as it was (SPEC §5 Widgets, Arrange).
interface Drag { id: WidgetId; pointerId: number; x0: number; y0: number; x: number; y: number; offsetX: number; offsetY: number; width: number; started: boolean }
const drag = ref<Drag | null>(null)
const over = ref<string | null>(null)
const isDragged = (id: WidgetId) => !!drag.value?.started && drag.value.id === id
const zones = computed(() => (drag.value?.started ? dropZones(store.layout, drag.value.id) : []))
const barAt = (row: number) => zones.value.find((z) => z.row === row)
const sidesOf = (id: WidgetId) => zones.value.filter((z) => z.target === id && (z.side === 'left' || z.side === 'right'))
const zoneClass = (z: DropZone) => [
  'flex items-center justify-center rounded-xl border-2 border-dashed px-2 text-center text-sm font-medium [overflow-wrap:anywhere]',
  over.value === z.key ? 'border-accent bg-accent text-accent-ink forced-colors:bg-[Highlight]' : 'border-accent/60 text-accent',
]
const zoneText = (z: DropZone, label: string) => (over.value === z.key && drag.value ? m.zoneHere(name(drag.value.id)) : label)
let draggedJustNow = false
let frame = 0

function grab(event: PointerEvent, id: WidgetId) {
  if (drag.value || event.button !== 0 || !list.value) return
  const tile = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-tile]')!.getBoundingClientRect()
  // The pointer is captured only once it moves (in follow), so a plain tap still clicks the handle.
  drag.value = { id, pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY, offsetX: event.clientX - tile.left, offsetY: event.clientY - tile.top, width: tile.width, started: false }
  window.addEventListener('pointermove', follow)
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('keydown', onEscape)
}

function follow(event: PointerEvent) {
  const d = drag.value
  if (!d || event.pointerId !== d.pointerId) return
  d.x = event.clientX
  d.y = event.clientY
  if (!d.started && Math.hypot(d.x - d.x0, d.y - d.y0) < 4) return
  if (!d.started) {
    d.started = true
    list.value?.setPointerCapture(d.pointerId)
    moving.value = null
    frame = requestAnimationFrame(scrollStep)
  }
  findZone()
}

/** The zone under the pointer, from the zones' places on the page. */
function findZone() {
  const d = drag.value
  if (!d) return
  const hit = [...(list.value?.querySelectorAll<HTMLElement>('[data-zone]') ?? [])].find((el) => {
    const r = el.getBoundingClientRect()
    return d.x >= r.left && d.x <= r.right && d.y >= r.top && d.y <= r.bottom
  })
  over.value = hit?.dataset.zone ?? null
}

/** Scroll the page while the tile is held near its top or bottom (under the sticky header, above the bottom bar). */
function scrollStep() {
  const d = drag.value
  if (!d?.started) return
  const zone = 96
  const top = 64 + zone
  const bottom = window.innerHeight - 64 - zone
  const speed = d.y < top ? -Math.min(1, (top - d.y) / zone) : d.y > bottom ? Math.min(1, (d.y - bottom) / zone) : 0
  if (speed) {
    window.scrollBy(0, speed * 14)
    findZone()
  }
  frame = requestAnimationFrame(scrollStep)
}

function release(event: PointerEvent) {
  const d = drag.value
  if (!d || event.pointerId !== d.pointerId) return
  const to = zones.value.find((z) => z.key === over.value)
  end()
  if (!d.started) return
  draggedJustNow = true
  setTimeout(() => (draggedJustNow = false)) // the click that may follow a drag, not a later tap
  if (to) void apply(dropWidget(store.layout, d.id, to.target, to.side), d.id, `[data-handle="${d.id}"]`)
  else void nextTick(() => list.value?.querySelector<HTMLButtonElement>(`[data-handle="${d.id}"]`)?.focus({ preventScroll: true }))
}

function onCancel(event: PointerEvent) {
  if (event.pointerId === drag.value?.pointerId) cancel(false)
}
function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  cancel(true)
}
function cancel(announce: boolean) {
  const d = drag.value
  if (!d) return
  end()
  if (announce && d.started) say(m.moveCancelled(name(d.id)))
}

function end() {
  cancelAnimationFrame(frame)
  window.removeEventListener('pointermove', follow)
  window.removeEventListener('pointerup', release)
  window.removeEventListener('pointercancel', onCancel)
  window.removeEventListener('keydown', onEscape)
  if (drag.value && list.value?.hasPointerCapture(drag.value.pointerId)) list.value.releasePointerCapture(drag.value.pointerId)
  drag.value = null
  over.value = null
}
onBeforeUnmount(() => {
  end()
  clearTimeout(sayTimer)
})

function tap(id: WidgetId) {
  if (draggedJustNow) return
  moving.value = moving.value === id ? null : id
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
</script>
