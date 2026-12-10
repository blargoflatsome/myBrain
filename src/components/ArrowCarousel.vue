<template>
  <!-- SPEC §2 Carousels: one thing at a time, never moving by itself. On a computer, round arrows either side that
       appear when the mouse is over it (or a key reaches them), none past either end, with "2 of 5" below; on a phone,
       swipe or tap a dot (a tap is needed as well as the swipe, WCAG 2.5.1); the left and right arrow keys too. -->
  <section :class="['flex flex-col items-center gap-3', { relative: centreOnAll }]" aria-roledescription="carousel" :aria-label="label" @keydown="onKeydown">
    <div :class="['group/carousel w-full', { relative: !centreOnAll }, frameClass]" :data-testid="`${testPrefix}-carousel`">
      <!-- touch-pan-y: the page still scrolls up and down, but a sideways swipe comes here instead of being taken by
           the browser (which would cancel the touch before it ends). -->
      <div class="touch-pan-y" @pointerdown="onPointerDown" @pointerup="onPointerUp" @pointercancel="swipeX = null">
        <slot />
      </div>
      <AppButton v-if="count > 1 && index > 0" ref="prev" kind="bare" type="button" :class="[arrow, prevClass]" :aria-label="c.previous" :data-testid="`${testPrefix}-prev`" @click="go(-1)">
        <AppIcon name="chevronLeft" size="size-6" :stroke-width="2.25" />
      </AppButton>
      <AppButton v-if="count > 1 && index < count - 1" ref="next" kind="bare" type="button" :class="[arrow, nextClass]" :aria-label="c.next" :data-testid="`${testPrefix}-next`" @click="go(1)">
        <AppIcon name="chevronRight" size="size-6" :stroke-width="2.25" />
      </AppButton>
    </div>
    <!-- Computer: where I am. -->
    <p v-if="count > 1" class="hidden text-sm text-muted tabular-nums md:block" :data-testid="`${testPrefix}-count`">{{ c.position(index + 1, count) }}</p>
    <!-- Phone: a dot for each, the current one highlighted. -->
    <div v-if="count > 1" class="flex flex-wrap justify-center gap-1 md:hidden" :data-testid="`${testPrefix}-dots`">
      <AppButton
        v-for="i in count"
        :key="i"
        kind="bare"
        class="flex size-8 items-center justify-center rounded-full"
        :aria-label="dotLabel(i, count)"
        :aria-current="i - 1 === index ? 'true' : undefined"
        @click="show(i - 1)"
      >
        <span class="block rounded-full transition-all" :class="i - 1 === index ? 'h-2.5 w-5 bg-ink' : 'size-2.5 border border-control bg-transparent'" aria-hidden="true" />
      </AppButton>
    </div>
    <p class="sr-only" aria-live="polite" :data-testid="`${testPrefix}-announcement`">{{ announcement }}</p>
  </section>
</template>

<script setup lang="ts">
// SPEC §2 Carousels: the one way to step through things one at a time (the Post Its, Up next). The page keeps what
// is shown (v-model:index) and draws it in the slot; this draws the arrows, count, dots and handles swipes and keys.
import AppButton from '@/components/AppButton.vue'
import { nextTick, ref } from 'vue'
import { messages } from '@/messages'
import AppIcon from '@/components/AppIcon.vue'

const props = withDefaults(
  defineProps<{
    count: number
    label: string
    /** What each dot says to a screen reader ("Show Post It 2 of 5"). */
    dotLabel: (n: number, total: number) => string
    testPrefix: string
    /** Sizes the area the arrows sit beside. */
    frameClass?: string
    /** Where the arrows sit: outside the frame by default. */
    prevClass?: string
    nextClass?: string
    /** Stops the keys and swipes (while editing in place). */
    paused?: boolean
    /** The arrows are centred up and down on the whole carousel ("2 of 5" included), not just the frame. */
    centreOnAll?: boolean
  }>(),
  { frameClass: '', prevClass: '-left-16', nextClass: '-right-16', paused: false, centreOnAll: false },
)
const index = defineModel<number>('index', { required: true })
const c = messages.carousel
const prev = ref<InstanceType<typeof AppButton> | null>(null)
const next = ref<InstanceType<typeof AppButton> | null>(null)
const announcement = ref('')

function show(to: number) {
  if (to < 0 || to >= props.count || to === index.value) return
  index.value = to
  announcement.value = c.position(to + 1, props.count)
}
function go(step: -1 | 1) {
  const fromArrow = document.activeElement === prev.value?.el ? 'prev' : document.activeElement === next.value?.el ? 'next' : null
  show(index.value + step)
  // At either end one arrow goes away: keep focus on the other one rather than losing it.
  if (fromArrow) void nextTick(() => (fromArrow === 'prev' ? prev.value ?? next.value : next.value ?? prev.value)?.focus())
}
function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (props.paused || target.closest('[contenteditable="true"], input, textarea, select, [role="radiogroup"]')) return
  if (event.key === 'ArrowLeft') go(-1)
  else if (event.key === 'ArrowRight') go(1)
  else return
  event.preventDefault()
}
const swipeX = ref<number | null>(null)
function onPointerDown(event: PointerEvent) {
  swipeX.value = event.pointerType === 'touch' && !props.paused ? event.clientX : null
}
function onPointerUp(event: PointerEvent) {
  if (swipeX.value === null) return
  const dx = event.clientX - swipeX.value
  swipeX.value = null
  if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
}

// Hidden until the mouse is over it or the keyboard reaches an arrow (so keyboard users always find them). A page can
// widen where the mouse shows them with a `group/carousel` box around it (Up next: the card above its buttons).
const arrow =
  'absolute top-1/2 z-10 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-md opacity-0 transition-opacity group-hover/carousel:opacity-100 group-focus-within/carousel:opacity-100 focus-visible:opacity-100 md:flex'
</script>
