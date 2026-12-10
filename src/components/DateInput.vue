<template>
  <div ref="root" class="relative flex flex-col gap-1">
    <label :for="id" :class="labelClass">{{ label }}</label>
    <!-- SPEC §5 Date fields: phone pickers don't all offer a way to empty the field, so an optional date has Clear. -->
    <div v-if="touch" class="flex items-center gap-2">
      <input
        :id="id"
        type="date"
        :value="modelValue ?? ''"
        :data-value="modelValue ?? ''"
        :min="min"
        :required="required"
        :aria-label="ariaLabel"
        :class="[fieldLooks[surface], 'min-w-0 flex-1']"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      >
      <AppButton v-if="!required && modelValue" kind="small" class="min-h-11! shrink-0" :aria-label="m.clearLabel(ariaLabel ?? label)" data-testid="date-clear" @click="clearOnPhone">{{ m.clear }}</AppButton>
    </div>
    <template v-else>
      <input
        :id="id"
        type="text"
        role="combobox"
        autocomplete="off"
        :value="text"
        :data-value="modelValue ?? ''"
        :data-min="min"
        :required="required"
        :aria-label="ariaLabel"
        aria-haspopup="grid"
        :aria-expanded="open"
        :aria-controls="gridId"
        :aria-activedescendant="open && active ? cellId(active) : undefined"
        :aria-describedby="hint ? `${id}-hint` : undefined"
        :placeholder="m.placeholder"
        :class="fieldLooks[surface]"
        data-testid="date-input"
        @input="onInput"
        @click="open ? (open = false) : showGrid()"
        @keydown="onKeydown"
        @blur="commit"
      >
      <span v-if="hint" :id="`${id}-hint`" class="text-xs text-muted">{{ hint }}</span>
      <div
        v-show="open"
        class="absolute top-full left-0 z-20 mt-1 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-control bg-surface p-2 text-ink shadow-lg"
        data-testid="date-grid"
        @mousedown.prevent
      >
        <div class="mb-1 flex items-center justify-between">
          <AppButton kind="icon" tabindex="-1" :aria-label="m.previousMonth" @click="moveMonth(-1)">‹</AppButton>
          <span class="text-sm font-semibold" aria-live="polite">{{ monthTitle }}</span>
          <AppButton kind="icon" tabindex="-1" :aria-label="m.nextMonth" @click="moveMonth(1)">›</AppButton>
        </div>
        <table :id="gridId" role="grid" :aria-label="monthTitle" class="w-full table-fixed border-collapse text-center text-sm">
          <thead>
            <tr>
              <th v-for="d in weekdayShort" :key="d" scope="col" class="pb-1 text-xs font-normal text-muted">{{ d }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="week in weeks" :key="week[0]">
              <td
                v-for="day in week"
                :id="cellId(day)"
                :key="day"
                role="gridcell"
                :aria-selected="day === modelValue"
                :aria-disabled="disabled(day) || undefined"
                :aria-label="dayLabel(day)"
                class="p-0.5"
              >
                <span
                  class="flex h-9 cursor-pointer items-center justify-center rounded-lg"
                  :class="[
                    day === active ? 'bg-accent text-accent-ink' : day === modelValue ? 'border border-accent font-semibold' : 'hover:bg-bg',
                    day.slice(0, 7) !== viewMonth ? 'text-muted' : '',
                    disabled(day) ? 'cursor-not-allowed line-through opacity-50' : '',
                    day === today && day !== active ? 'underline' : '',
                  ]"
                  @click="choose(day)"
                  @mousemove="active = day"
                >{{ Number(day.slice(8)) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="mt-1 flex justify-between text-sm">
          <AppButton kind="bare" tabindex="-1" class="min-h-10 rounded-lg px-2 hover:bg-bg" @click="choose(today)">{{ m.today }}</AppButton>
          <AppButton v-if="!required && modelValue" kind="bare" tabindex="-1" class="min-h-10 rounded-lg px-2 text-muted hover:bg-bg" @click="clear">{{ m.clear }}</AppButton>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Date fields, the partner of the time fields. On a computer: type a day ("tomorrow", "Fri", "Nov 20",
// "11/20") or pick it from a month grid (an accessible combobox with a grid: arrows move by day and week, Page Up and
// Page Down by month, Enter picks, Escape closes just the grid). On a phone or tablet: the device's own date picker.
import { fieldLooks, type FieldSurface } from '@/ui/styles'
import AppButton from '@/components/AppButton.vue'
import { FIELD_CHANGED } from '@/composables/useFieldError'
import { computed, ref, useId, watch } from 'vue'
import { useTypedField } from '@/composables/useTypedField'
import { addMonths, monthGrid } from '@/time/months'
import { dateReader, loadDateReader } from '@/time/typedDate'
import { readIsoDate } from '@/time/isoDate'
import { addDays, deviceTimeZone, todayIn } from '@/time/days'
import { dayLabel } from '@/ui/dates'
import { messages } from '@/messages'

const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined
    label: string
    ariaLabel?: string
    required?: boolean
    min?: string
    hint?: string
    labelClass?: string
    /** What the box sits on (src/ui/styles.ts fieldLooks); none by default. */
    surface?: FieldSurface
  }>(),
  { ariaLabel: undefined, required: false, min: undefined, hint: undefined, labelClass: 'pb-2 text-sm text-muted', surface: 'custom' },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const m = messages.dateInput
const weekdayShort = messages.habits.weekdayNames.map((d) => d.slice(0, 2))

const root = ref<HTMLElement | null>(null)
const id = useId()
const gridId = `${id}-grid`
const cellId = (day: string) => `${id}-d-${day}`

const today = todayIn(deviceTimeZone())
const { touch, text, type, settle, pick } = useTypedField({
  value: () => props.modelValue ?? '',
  show: (v) => dayLabel(v, today),
  required: () => props.required,
  save: (v) => {
    emit('update:modelValue', v)
    // A pick from the list (or the grid) fires no input event, so a refused field hears it this way (useFieldError).
    root.value?.dispatchEvent(new Event(FIELD_CHANGED, { bubbles: true }))
  },
})
// Ready before anything is typed: the typed box is the only one that reads typed days.
watch(touch, (t) => !t && void loadDateReader(), { immediate: true })

const open = ref(false)
const active = ref<string | null>(null)
// The month shown moves only with the keyboard, the ‹ › buttons or a typed day; pointing at a day of the next or
// last month just highlights it, so the grid never changes under the mouse.
const viewMonth = ref(today.slice(0, 7))
function goTo(day: string) {
  active.value = day
  viewMonth.value = day.slice(0, 7)
}
const weeks = computed(() => monthGrid(`${viewMonth.value}-01`))
const monthTitle = computed(() => {
  const [y, mo] = viewMonth.value.split('-').map(Number)
  return new Date(Date.UTC(y!, mo! - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
})
const disabled = (day: string) => !!props.min && day < props.min

function showGrid() {
  open.value = true
  goTo(props.modelValue || (props.min && props.min > today ? props.min : today))
}
function onInput(event: Event) {
  const typed = type(event)
  if (typed === null) return
  // A full date (pasted, filled in by the browser) is used straight away, so a Save right after it never misses it.
  const exact = readIsoDate(typed)
  if (exact) return useTyped(exact)
  const read = dateReader()
  if (read) return useTyped(read(typed, today))
  // Still loading (typed at once): read it when it's here, unless something else was typed by then.
  void loadDateReader().then((r) => text.value === typed && useTyped(r(typed, today)))
}
function useTyped(day: string | null) {
  if (day && !disabled(day)) {
    emit('update:modelValue', day)
    if (open.value) goTo(day)
  }
}
async function commit() {
  // A day typed while the reader was loading is read first, so it isn't put back.
  if (!dateReader()) await loadDateReader()
  open.value = false
  settle()
}
function choose(day: string) {
  if (disabled(day)) return
  pick(day)
  open.value = false
}
function clear() {
  pick('')
  open.value = false
}
function moveMonth(by: number) {
  // From the month on screen, even when the mouse rests on a day of the next or last month.
  const from = active.value?.slice(0, 7) === viewMonth.value ? active.value : `${viewMonth.value}-01`
  goTo(addMonths(from, by))
}
const MOVES: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
function onKeydown(event: KeyboardEvent) {
  if (!open.value) {
    if (event.key === 'ArrowDown' || (event.key === 'ArrowUp' && event.altKey)) {
      event.preventDefault()
      showGrid()
    }
    return
  }
  if (event.key in MOVES) {
    event.preventDefault()
    goTo(addDays(active.value ?? today, MOVES[event.key]!))
  } else if (event.key === 'PageDown' || event.key === 'PageUp') {
    event.preventDefault()
    moveMonth(event.key === 'PageDown' ? 1 : -1)
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    const week = weeks.value.find((w) => w.includes(active.value ?? ''))
    if (week) goTo(event.key === 'Home' ? week[0]! : week[6]!)
  } else if (event.key === 'Enter' && active.value) {
    event.preventDefault()
    choose(active.value)
  } else if (event.key === 'Escape') {
    // jscpd:ignore-start: DateInput and TimeInput close their pop-up and clear on a phone the same way.
    // Close the grid only, not the window it sits in.
    event.preventDefault()
    event.stopPropagation()
    open.value = false
  }
}
/** The phone's Clear: empties the field and, like a pick, tells a refused field it changed (useFieldError). */
function clearOnPhone() {
  emit('update:modelValue', '')
  root.value?.dispatchEvent(new Event(FIELD_CHANGED, { bubbles: true }))
}
// jscpd:ignore-end
</script>
