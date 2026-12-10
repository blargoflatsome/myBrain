<template>
  <div ref="root" class="relative flex flex-col gap-1">
    <label :for="id" :class="labelClass">{{ label }}</label>
    <!-- SPEC §5 Time fields: phone pickers don't all offer a way to empty the field, so an optional time has Clear. -->
    <div v-if="touch" class="flex items-center gap-2">
      <input
        :id="id"
        type="time"
        :value="value"
        :required="required"
        :aria-label="ariaLabel"
        :class="[fieldLooks[surface], 'min-w-0 flex-1']"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      >
      <AppButton v-if="!required && value" kind="small" class="min-h-11! shrink-0" :aria-label="messages.timeInput.clearLabel(ariaLabel ?? label)" data-testid="time-clear" @click="clearOnPhone">{{ messages.timeInput.clear }}</AppButton>
    </div>
    <template v-else>
      <input
        :id="id"
        type="text"
        role="combobox"
        inputmode="numeric"
        autocomplete="off"
        :value="text"
        :required="required"
        :aria-label="ariaLabel"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="listId"
        :aria-activedescendant="open && active ? optionId(active) : undefined"
        :placeholder="messages.timeInput.placeholder"
        :class="fieldLooks[surface]"
        @input="onInput"
        @click="open ? (open = false) : showList()"
        @keydown="onKeydown"
        @blur="commit"
      >
      <ul
        v-show="open"
        :id="listId"
        ref="list"
        role="listbox"
        :aria-label="messages.timeInput.listLabel"
        class="absolute top-full right-0 left-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-control bg-surface p-1 text-base text-ink shadow-lg"
        @mousedown.prevent
      >
        <li
          v-for="t in QUARTER_HOURS"
          :id="optionId(t)"
          :key="t"
          role="option"
          :aria-selected="t === value"
          class="flex min-h-10 cursor-pointer items-center rounded-lg px-3"
          :class="[t === active ? 'bg-accent text-accent-ink' : 'hover:bg-bg', t === value && t !== active ? 'font-semibold' : '']"
          @click="choose(t)"
          @mousemove="active = t"
        >
          {{ formatTime(t) }}
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Time fields. On a computer: type a time ("8", "830", "6pm") or pick from a list every 15 minutes, like
// Google Calendar (an accessible combobox). On a phone or tablet: the device's own time picker.
import { fieldLooks, type FieldSurface } from '@/ui/styles'
import AppButton from '@/components/AppButton.vue'
import { FIELD_CHANGED } from '@/composables/useFieldError'
import { computed, nextTick, ref, useId } from 'vue'
import { formatTime, nearestQuarter, parseTime, QUARTER_HOURS } from '@/time/parse'
import { useTypedField } from '@/composables/useTypedField'
import { messages } from '@/messages'

const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined
    label: string
    /** A fuller name for screen readers when the visible label is short (for example "Starts Time"). */
    ariaLabel?: string
    required?: boolean
    labelClass?: string
    /** What the box sits on (src/ui/styles.ts fieldLooks); none by default. */
    surface?: FieldSurface
  }>(),
  { ariaLabel: undefined, required: false, labelClass: 'pb-2 text-sm text-muted', surface: 'custom' },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLElement | null>(null)
const id = useId()
const listId = `${id}-list`

const value = computed(() => (props.modelValue ? props.modelValue.slice(0, 5) : ''))
const { touch, text, type, settle, pick } = useTypedField({
  value: () => value.value,
  show: formatTime,
  required: () => props.required,
  save: (v) => {
    emit('update:modelValue', v)
    // A pick from the list (or the grid) fires no input event, so a refused field hears it this way (useFieldError).
    root.value?.dispatchEvent(new Event(FIELD_CHANGED, { bubbles: true }))
  },
})

const open = ref(false)
const active = ref<string | null>(null)
const list = ref<HTMLUListElement | null>(null)
const optionId = (t: string) => `${id}-opt-${t.replace(':', '')}`

async function showList(at?: string | null) {
  open.value = true
  active.value = at ?? nearestQuarter(value.value)
  await nextTick()
  scrollToActive()
}
function scrollToActive() {
  if (!list.value || !active.value) return
  const el = list.value.querySelector<HTMLElement>(`#${CSS.escape(optionId(active.value))}`)
  if (el) list.value.scrollTop = el.offsetTop - list.value.clientHeight / 2 + el.clientHeight / 2
}

function onInput(event: Event) {
  const typed = type(event)
  if (typed === null) return
  const parsed = parseTime(typed)
  if (parsed) {
    emit('update:modelValue', parsed)
    // Typing never opens the list (it would cover the fields below); if it's already open, it follows along.
    if (open.value) {
      active.value = nearestQuarter(parsed)
      void nextTick(scrollToActive)
    }
  }
}
function commit() {
  open.value = false
  settle()
}
function choose(t: string) {
  pick(t)
  open.value = false
}
function step(by: number) {
  const at = QUARTER_HOURS.indexOf(active.value ?? nearestQuarter(value.value))
  active.value = QUARTER_HOURS[(at + by + QUARTER_HOURS.length) % QUARTER_HOURS.length]!
  void nextTick(scrollToActive)
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) void showList()
    else step(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'PageDown' || event.key === 'PageUp') {
    if (!open.value) return
    event.preventDefault()
    step(event.key === 'PageDown' ? 4 : -4)
  } else if (event.key === 'Enter' && open.value && active.value) {
    event.preventDefault()
    choose(active.value)
  } else if (event.key === 'Escape' && open.value) {
    // jscpd:ignore-start: DateInput and TimeInput close their pop-up and clear on a phone the same way.
    // Close the list only, not the window it sits in.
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
