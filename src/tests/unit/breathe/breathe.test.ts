// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { breathAt, cycleMs, lastPattern, leftMs, pauseBreathe, rememberPattern, resumeBreathe, sessionMs, shownMs, startBreathe, BREATHE_MS, PATTERN_NAMES } from '@/breathe/breathe'

const t0 = Date.UTC(2026, 10, 15, 14, 0)
/** The breath at each second of one round, as one letter each. */
const round = (pattern: (typeof PATTERN_NAMES)[number]) =>
  Array.from({ length: cycleMs(pattern) / 1000 }, (_, s) => breathAt(startBreathe(t0, pattern), t0 + s * 1000)[0]).join('')

describe('Spec §5 Breathe', () => {
  it('each pattern breathes in, holds and breathes out for its own seconds', () => {
    expect(round('calm')).toBe('iiii' + 'oooooooo')
    expect(round('box')).toBe('iiii' + 'hhhh' + 'oooo' + 'hhhh')
    expect(round('478')).toBe('iiii' + 'hhhhhhh' + 'oooooooo')
  })

  it.each(PATTERN_NAMES)('%s counts down 5 minutes, then finishes the breath it is on', (pattern) => {
    const s = startBreathe(t0, pattern)
    expect(shownMs(s, t0)).toBe(BREATHE_MS)
    expect(shownMs(s, t0 + BREATHE_MS)).toBe(0)
    const extra = leftMs(s, t0 + BREATHE_MS)
    expect((BREATHE_MS + extra) % cycleMs(pattern)).toBe(0)
    expect(extra).toBeLessThan(cycleMs(pattern))
    expect(leftMs(s, t0 + sessionMs(pattern) + 60_000)).toBe(0)
  })

  it('pause keeps the time left and the breath; resume carries on from there', () => {
    const later = t0 + 10 * 60_000
    const paused = pauseBreathe(startBreathe(t0, 'box'), t0 + 5_000)
    expect(shownMs(paused, later)).toBe(BREATHE_MS - 5_000)
    expect(breathAt(paused, later)).toBe('hold')
    const resumed = resumeBreathe(paused, later)
    expect(breathAt(resumed, later + 3_000)).toBe('out')
    expect(shownMs(resumed, later + 3_000)).toBe(BREATHE_MS - 8_000)
  })

  it('starts with Calm, then with the last pattern chosen on this device', () => {
    localStorage.clear()
    expect(lastPattern()).toBe('calm')
    rememberPattern('478')
    expect(lastPattern()).toBe('478')
    localStorage.setItem('my-brain:breathe-pattern', 'gone')
    expect(lastPattern()).toBe('calm')
  })
})
