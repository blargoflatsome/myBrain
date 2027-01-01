// SPEC §5 Breathe: whether Breathe is open, so the header, the Focus timer and I'm stuck can all open the one window.
// It lives on this device only and isn't saved; nothing is shared.
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useBrainStore } from '@/stores/brain'
import { lastPattern, leftMs, pauseBreathe, rememberPattern, resumeBreathe, startBreathe, type BreatheState, type Pattern } from '@/breathe/breathe'

export const useBreatheStore = defineStore('breathe', () => {
  const brain = useBrainStore()
  /** null when Breathe is closed. */
  const state = ref<BreatheState | null>(null)
  /** The 5 minutes are up, and the last breath finished. */
  const finished = ref(false)

  function open() {
    state.value = startBreathe(Date.now(), lastPattern())
    finished.value = false
  }
  /** Another pattern starts the 5 minutes over, on a breath in, and is kept for next time. */
  function choose(pattern: Pattern) {
    if (!state.value || pattern === state.value.pattern) return
    rememberPattern(pattern)
    open()
  }
  function close() {
    state.value = null
    finished.value = false
  }
  function togglePause() {
    if (!state.value || finished.value) return
    const now = Date.now()
    state.value = state.value.pausedMs === null ? pauseBreathe(state.value, now) : resumeBreathe(state.value, now)
  }
  /**
   * Call often; true once, when the 5 minutes (and the last breath) run out. That finish is kept for its trophies (SPEC §5 Breathe): only a
   * finished 5 minutes, never one paused or closed early.
   */
  function tick(now: number): boolean {
    if (!state.value || finished.value || state.value.pausedMs !== null || leftMs(state.value, now) > 0) return false
    finished.value = true
    void brain.finishBreathe()
    return true
  }

  return { state, finished, open, choose, close, togglePause, tick }
})
