<template>
  <AppDialog
    ref="dialog" size="full"
    :aria-label="m.heading"
    data-testid="breathe"
    @close="breathe.close()"
  >
    <div v-if="breathe.state" :class="[fullCentre, 'gap-8']">
      <div class="relative grid size-[min(18rem,80vw,45dvh)] place-items-center">
        <!-- The ring follows the same lengths as the words (style.css); reduce motion keeps it still. -->
        <span
          :key="ringKey"
          class="breathe-ring absolute inset-0 rounded-full border-4 border-accent bg-accent/10"
          :data-pattern="breathe.state.pattern"
          :class="{ 'breathe-ring-paused': paused || breathe.finished }"
          aria-hidden="true"
        />
        <div class="relative flex flex-col items-center gap-2 text-center">
          <!-- Not read out on every breath (SPEC §5 Breathe); screen readers hear the start and the end. -->
          <p class="text-2xl font-semibold" aria-hidden="true" data-testid="breathe-word">{{ breathe.finished ? m.doneShort : m[breath] }}</p>
          <p class="text-4xl font-bold tabular-nums" role="timer" :aria-label="m.timeLeft(time)" data-testid="breathe-time">{{ time }}</p>
        </div>
      </div>
      <p v-if="breathe.finished" class="max-w-md text-center text-lg" data-testid="breathe-done">{{ m.done }}</p>
      <div v-else class="flex flex-col items-center gap-3">
        <ChoiceChips :label="m.pattern" label-hidden :options="patterns" :model-value="breathe.state.pattern" test-id="breathe-pattern" @update:model-value="choose" />
        <p class="text-sm text-muted" data-testid="breathe-how">{{ m.how[breathe.state.pattern] }}</p>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        <AppButton v-if="!breathe.finished" kind="secondary" data-testid="breathe-pause" autofocus @click="breathe.togglePause()">
          {{ paused ? m.resume : m.pause }}
        </AppButton>
        <AppButton v-else kind="primary" data-testid="breathe-finish" autofocus @click="dialog?.close()">{{ m.finish }}</AppButton>
      </div>
      <CloseX :label="m.close" @click="dialog?.close()" />
    </div>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 Breathe: a full-screen window, a 5-minute timer inside a ring that grows as I breathe in, waits while I hold and
// shrinks as I breathe out, in the pattern I pick under it. A real window (showModal), so it opens above the Focus timer or anything else that's open.
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import CloseX from '@/components/CloseX.vue'
import { breathAt, PATTERN_NAMES, shownMs, type Pattern } from '@/breathe/breathe'
import { clock } from '@/focus/timer'
import { useBreatheStore } from '@/stores/breathe'
import { useWakeLock } from '@/composables/useWakeLock'
import { messages } from '@/messages'
import { fullCentre } from '@/ui/styles'

const breathe = useBreatheStore()
const m = messages.breathe

const now = ref(Date.now())
const time = computed(() => clock(breathe.state ? shownMs(breathe.state, now.value) : 0))
const breath = computed(() => (breathe.state ? breathAt(breathe.state, now.value) : 'in'))
const paused = computed(() => breathe.state?.pausedMs != null)
const announcement = ref('')
// A fresh ring each time Breathe opens or the pattern changes, so its first breath starts with the words.
const ringKey = ref(0)

const patterns = PATTERN_NAMES.map((value) => ({ value, label: m.patterns[value] }))
function choose(pattern: Pattern) {
  if (pattern === breathe.state?.pattern) return
  breathe.choose(pattern)
  now.value = Date.now()
  ringKey.value++
  announcement.value = m.changed(m.patterns[pattern], m.how[pattern])
}

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const showing = computed(() => !!breathe.state)
watch(
  [showing, dialog],
  async ([show, el]) => {
    if (!el) return
    if (show && !el.open) {
      ringKey.value++
      el.showModal()
      announcement.value = ''
      await nextTick()
      if (breathe.state) announcement.value = m.started(m.how[breathe.state.pattern])
    } else if (!show && el.open) el.close()
  },
  { immediate: true, flush: 'post' },
)

// A quarter-second tick keeps the words in step with the ring.
let ticker: ReturnType<typeof setInterval> | undefined
watch(
  showing,
  (show) => {
    clearInterval(ticker)
    if (!show) return
    now.value = Date.now()
    ticker = setInterval(() => {
      now.value = Date.now()
      if (breathe.tick(now.value)) {
        announcement.value = m.done
        navigator.vibrate?.(200)
      }
    }, 250)
  },
  { immediate: true },
)
onScopeDispose(() => clearInterval(ticker))

useWakeLock(() => showing.value && !breathe.finished)
</script>
