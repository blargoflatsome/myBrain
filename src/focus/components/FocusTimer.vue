<template>
  <!-- Full screen: black, with only the time and what to do now (SPEC §5 Focus timer). A real window (showModal), so it
       sits above any other window and the page behind is inert; Escape minimizes it. -->
  <!-- eslint-disable-next-line mentok/shared-look -- the one black window, so the timer is all I see (SPEC §5 Focus timer) -->
  <AppDialog
    size="full"
    :open="showing"
    class="bg-black! text-white!"
    :aria-label="m.heading"
    data-testid="focus-timer"
    @close="onClose"
  >
    <!-- SPEC §5 Focus timer, the quiet room (FocusDots, shared with the TV). Screen readers hear one line instead. -->
    <div v-if="showing" class="pointer-events-none absolute inset-0" aria-hidden="true" data-testid="focus-room">
      <FocusDots :dots="focus.room.dots" :now="now" :playing="glows.playing.value" />
    </div>
    <p v-if="showing && focus.room.dots.length" class="sr-only">{{ m.othersHere }}</p>

    <!-- As much room below as the status bar takes above, so the time stays in the middle of the screen. -->
    <div v-if="showing && focus.state" class="flex min-h-full flex-col items-center justify-center gap-6 px-6 pb-(--window-top)">
      <!-- On iPhones the full-screen window runs under the status bar and notch (viewport-fit=cover), so the ✕ sits
           inside the safe area and above the text. Its own ring keeps it visible on any black. -->
      <!-- eslint-disable-next-line mentok/shared-look -- white on the black screen -->
      <AppButton kind="bare" :class="[round, 'absolute top-[max(1rem,var(--status-bar))] right-[max(1rem,var(--notch-right))] z-10 border border-white/40']" :aria-label="m.close" data-testid="focus-close" @click="focus.stop()">
        <AppIcon name="close" size="size-7" />
      </AppButton>
      <p class="relative text-2xl font-semibold" data-testid="focus-phase">{{ m.phase[focus.state.phase] }}</p>
      <p class="relative text-[min(28vw,10rem)] leading-none font-bold tabular-nums" data-testid="focus-time" role="timer" :aria-label="m.timeLeft(time)">{{ time }}</p>
      <p class="relative text-base text-white/70" data-testid="focus-round">{{ m.round(focus.state.round) }}</p>
      <!-- SPEC §5 Celebrations: after a work part, a soft ripple and how much I've focused today. -->
      <span v-if="rippling" :key="rippleKey" class="celebrate-ripple pointer-events-none absolute top-1/2 left-1/2 -mt-32 -ml-32 size-64 rounded-full border-4 border-done" aria-hidden="true" />
      <p v-if="focusedToday" class="relative text-base font-semibold text-done" data-testid="focus-today">{{ messages.celebrations.focusToday(focusedToday) }}</p>
      <div class="relative mt-4 flex flex-wrap justify-center gap-3">
        <!-- eslint-disable-next-line mentok/shared-look -- white on the black screen -->
        <AppButton kind="bare" :class="pill" data-testid="focus-pause" autofocus @click="focus.togglePause()">{{ paused ? m.resume : m.pause }}</AppButton>
        <!-- eslint-disable-next-line mentok/shared-look -- white on the black screen -->
        <AppButton kind="bare" :class="pill" @click="focus.skipPart()">{{ m.skip }}</AppButton>
        <!-- eslint-disable-next-line mentok/shared-look -- white on the black screen -->
        <AppButton kind="bare" :class="pill" data-testid="focus-minimize" @click="focus.minimized = true">{{ m.minimize }}</AppButton>
      </div>
    </div>
  </AppDialog>

  <!-- Minimized: a small pill in the bottom-left corner of every page; tap it to open the full screen again. -->
  <!-- eslint-disable-next-line mentok/shared-look -- the black screen made small -->
  <AppButton
    v-if="focus.state && focus.minimized"
    kind="bare"
    class="fixed bottom-[calc(4.5rem+var(--home-bar))] left-4 z-40 md:bottom-[max(1rem,var(--home-bar))] flex min-h-12 items-center gap-2 rounded-full bg-black px-4 font-semibold text-white shadow-lg tabular-nums md:left-60"
    :aria-label="m.openPill(m.phaseShort[focus.state.phase], time)"
    data-testid="focus-pill"
    @click="focus.minimized = false"
  >
    <span class="size-2.5 rounded-full" :class="focus.state.phase === 'work' ? 'bg-prio-high' : 'bg-done'" aria-hidden="true" />
    <span aria-hidden="true">{{ m.phaseShort[focus.state.phase] }} · {{ time }}</span>
  </AppButton>

  <p class="sr-only" aria-live="assertive">{{ announcement }}</p>
</template>

<script setup lang="ts">
// SPEC §5 Focus timer: a full-screen Pomodoro timer that can be minimized to a pill and keeps going.
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useFocusStore } from '@/stores/focus'
import { clock, remainingMs } from '@/focus/timer'
import { useDotGlows } from '@/focus/dotGlow'
import FocusDots from '@/focus/components/FocusDots.vue'
import { useCelebrateStore } from '@/stores/celebrate'
import { chime } from '@/focus/chime'
import { messages } from '@/messages'
import { useWakeLock } from '@/composables/useWakeLock'

const focus = useFocusStore()
const m = messages.focus
const celebrate = useCelebrateStore()

// SPEC §5 Focus timer: a dot glows in a colour for what that person just finished (not with Celebrations off).
const glows = useDotGlows(() => celebrate.level !== 'off')
watch(() => focus.room.dots, (dots) => glows.update(dots), { immediate: true })

const now = ref(Date.now())
const time = computed(() => (focus.state ? clock(remainingMs(focus.state, now.value)) : '00:00'))
const paused = computed(() => focus.state?.pausedMs !== null && focus.state?.pausedMs !== undefined)
const announcement = ref('')

// Open while the timer shows; Escape (or the browser closing it) minimizes the timer, never stops it.
const showing = computed(() => !!focus.state && !focus.minimized)
function onClose() {
  if (showing.value) focus.minimized = true
}

function check() {
  now.value = Date.now()
  const { ended, work } = focus.tick(now.value)
  if (ended && focus.state) partEnded(work > 0)
}
const ticker = setInterval(check, 1000)
const onVisible = () => {
  if (document.visibilityState === 'visible') check()
}
document.addEventListener('visibilitychange', onVisible)
onScopeDispose(() => {
  clearInterval(ticker)
  document.removeEventListener('visibilitychange', onVisible)
})

// Minutes of focus finished today, shown once there are some.
const focusedToday = ref(Math.round(focus.focusToday() / 60_000))
const rippling = ref(false)
const rippleKey = ref(0)

// When a part ends: a soft chime, a short vibration, and a notification if I'm in another app.
function partEnded(workEnded: boolean) {
  const next = focus.state!.phase
  announcement.value = m.nowPhase[next]
  if (workEnded) {
    focusedToday.value = Math.round(focus.focusToday() / 60_000)
    announcement.value = `${messages.celebrations.focusDone} ${m.nowPhase[next]}`
    rippling.value = true
    rippleKey.value++
    setTimeout(() => (rippling.value = false), 1500)
  }
  chime()
  navigator.vibrate?.([200, 100, 200])
  if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
    void navigator.serviceWorker?.ready.then((reg) => reg.showNotification(m.heading, { body: m.notify[next], tag: 'focus-timer' })).catch(() => {})
  }
}
// Keep the screen awake while the full-screen timer is showing.
useWakeLock(() => showing.value)
// Ask once, when the timer starts, so a notification can arrive while I'm in another app.
watch(
  showing,
  (isShowing) => {
    if (isShowing && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {})
  },
  { immediate: true },
)

const round = 'flex size-12 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white'
const pill = 'min-h-12 rounded-full border border-white/40 px-5 font-semibold text-white hover:bg-white/10'
</script>
