// SPEC §5 Breathe: a 5-minute timer with a breathing guide. Like the Focus timer it is worked out from times, not a
// ticking counter, so it keeps time if the screen sleeps for a moment.
import { readKey, writeKey } from '@/ui/storage'

export const BREATHE_MS = 5 * 60_000

export type Breath = 'in' | 'hold' | 'out'
/** The breathing patterns, each one breath long, in seconds. The ring's animations in style.css use the same lengths. */
export const PATTERNS = {
  calm: [['in', 4], ['out', 8]],
  box: [['in', 4], ['hold', 4], ['out', 4], ['hold', 4]],
  '478': [['in', 4], ['hold', 7], ['out', 8]],
} as const satisfies Record<string, readonly (readonly [Breath, number])[]>
export type Pattern = keyof typeof PATTERNS
/** In the order they're offered (an object would put 478 first). */
export const PATTERN_NAMES: readonly Pattern[] = ['calm', 'box', '478']

/** How long one breath of this pattern takes. */
export const cycleMs = (pattern: Pattern): number => PATTERNS[pattern].reduce((sum, [, seconds]) => sum + seconds * 1000, 0)
/** The whole session: 5 minutes, then the rest of the breath I'm on, so it never stops me partway through one. */
export const sessionMs = (pattern: Pattern): number => Math.ceil(BREATHE_MS / cycleMs(pattern)) * cycleMs(pattern)

const KEY = 'my-brain:breathe-pattern'
/** The pattern I chose last on this device; Calm until I choose. */
export const lastPattern = (): Pattern => PATTERN_NAMES.find((p) => p === readKey(KEY)) ?? 'calm'
/** Remembers the pattern on this device, for next time. */
export const rememberPattern = (pattern: Pattern): void => writeKey(KEY, pattern)

export interface BreatheState {
  pattern: Pattern
  /** When the session is up (ms since 1970), while running. */
  endsAt: number | null
  /** Session time left when paused. */
  pausedMs: number | null
}

export function startBreathe(now: number, pattern: Pattern): BreatheState {
  return { pattern, endsAt: now + sessionMs(pattern), pausedMs: null }
}

/** Time left in the session, the last breath included. */
export function leftMs(state: BreatheState, now: number): number {
  return Math.max(0, state.pausedMs ?? (state.endsAt ?? now) - now)
}

/** What the timer shows: 5 minutes down to 0, where it waits while the last breath finishes. */
export function shownMs(state: BreatheState, now: number): number {
  return Math.max(0, leftMs(state, now) - (sessionMs(state.pattern) - BREATHE_MS))
}

/** Breathing in, holding or breathing out, from how long Breathe has been going. */
export function breathAt(state: BreatheState, now: number): Breath {
  let into = (sessionMs(state.pattern) - leftMs(state, now)) % cycleMs(state.pattern)
  for (const [breath, seconds] of PATTERNS[state.pattern]) {
    if (into < seconds * 1000) return breath
    into -= seconds * 1000
  }
  return 'in'
}

export function pauseBreathe(state: BreatheState, now: number): BreatheState {
  return state.pausedMs === null ? { ...state, endsAt: null, pausedMs: leftMs(state, now) } : state
}

export function resumeBreathe(state: BreatheState, now: number): BreatheState {
  return state.pausedMs === null ? state : { ...state, endsAt: now + state.pausedMs, pausedMs: null }
}
