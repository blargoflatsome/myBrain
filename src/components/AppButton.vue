<template>
  <RouterLink v-if="to" :to="to" :class="[look, layout]"><slot /></RouterLink>
  <a v-else-if="href" :href="href" :class="[look, layout]"><slot /></a>
  <button
    v-else
    ref="el"
    :type="type"
    :disabled="disabled"
    :aria-disabled="pending || busy || undefined"
    :aria-busy="spinning || undefined"
    :class="[look, anchor, layout]"
    @click="press"
  >
    <span :class="spinning ? 'invisible' : 'contents'"><slot /></span>
    <span v-if="spinning" class="absolute inset-0 flex items-center justify-center" data-testid="button-spinner">
      <span class="button-spinner" aria-hidden="true" />
      <span class="sr-only">{{ messages.button.working }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
// SPEC §2 Buttons: the one button for every action, so each kind looks and sizes the same everywhere, looks plainly
// unavailable when disabled, and shows a spinner when what it started takes a moment (WCAG 4.1.3 via aria-busy).
import { computed, normalizeClass, onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { messages } from '@/messages'
import { buttonLooks, buttonLooksOn, type ButtonKind } from '@/ui/styles'

const props = withDefaults(
  defineProps<{
    kind?: ButtonKind
    /** On or off, for a kind that has both looks (buttonLooksOn): a filter that's on, the chosen tab. */
    on?: boolean
    type?: 'button' | 'submit'
    disabled?: boolean
    /** Set by the screen while something this button started is still going (a form's Save). */
    busy?: boolean
    /** A link in the app that looks like this kind of button. */
    to?: RouteLocationRaw
    /** A link out of the app (a text or email to send) that looks like this kind of button. */
    href?: string
    /** Taken as a prop so its promise can be awaited: the spinner shows while it runs. */
    onClick?: (event: MouseEvent) => unknown
  }>(),
  { kind: 'secondary', on: false, type: 'button', disabled: false, busy: false, to: undefined, href: undefined, onClick: undefined },
)

/** How long an action runs before the spinner shows, so quick ones never flicker. */
const SPINNER_AFTER_MS = 300

const look = computed(() => (props.on && buttonLooksOn[props.kind]) || buttonLooks[props.kind])
// A bare button keeps only its caller's classes; every other kind centres its words and icon.
const layout = computed(() => (props.kind === 'bare' ? '' : 'inline-flex items-center justify-center gap-1.5'))
// The spinner sits over the words, so every button anchors it (bare ones too), unless the caller already positions it
// (the close ✕, the capture button).
const attrs = useAttrs()
const anchor = computed(() => (/\b(absolute|fixed|sticky)\b/.test(normalizeClass(attrs.class)) ? '' : 'relative'))
const el = ref<HTMLButtonElement | null>(null)
const pending = ref(false)
const late = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

// A window this press opened (Delete this task?) is waited on, not worked on: no spinner behind it.
const waitingOnWindow = () => [...document.querySelectorAll('dialog[open]')].some((d) => !d.contains(el.value))
const spinning = ref(false)
function startClock() {
  stopClock()
  const started = Date.now()
  timer = setInterval(() => {
    late.value = Date.now() - started >= SPINNER_AFTER_MS
    spinning.value = late.value && !waitingOnWindow()
  }, 100)
}
function stopClock() {
  clearInterval(timer)
  late.value = false
  spinning.value = false
}
watch(() => props.busy, (on) => (on ? startClock() : pending.value || stopClock()))
onBeforeUnmount(() => clearInterval(timer))

defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), el })

async function press(event: MouseEvent) {
  // A second press while the first is still going would do it twice.
  if (pending.value || props.busy) {
    event.preventDefault()
    return
  }
  const answer = props.onClick?.(event)
  if (!(answer instanceof Promise)) return
  pending.value = true
  startClock()
  try {
    await answer
  } finally {
    pending.value = false
    if (!props.busy) stopClock()
  }
}
</script>
