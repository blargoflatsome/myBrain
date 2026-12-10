import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { CYCLE_MS, useDotGlows } from '@/focus/dotGlow'
import { GLOW_MS, type DotKind, type RoomDot } from '@/focus/room'
import { useRoomCheckIns } from '@/focus/roomCheckIns'
import type { FocusState } from '@/focus/timer'

/** A dot carrying finished kinds; a bare kind was added by this set (`seq`), a [kind, n] pair by an earlier set n. */
const dot = (done: (DotKind | [DotKind, number])[], seq: number, id = 'a'): RoomDot => ({
  id,
  endsAt: Date.now() + 600_000,
  done: done.map((k) => (typeof k === 'string' ? { kind: k, seq } : { kind: k[0], seq: k[1] })),
  seq,
})

describe('SPEC §5 Focus timer: a dot glows in a colour for what that person finished', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function setup(enabled = true) {
    const scope = effectScope()
    const glows = scope.run(() => useDotGlows(() => enabled))!
    return { glows, stop: () => scope.stop() }
  }

  it('cycles each kind once, in order, then goes back to normal', () => {
    const { glows, stop } = setup()
    glows.update([dot(['task', 'habit', 'quest'], 1)])
    expect(glows.playing.value.a).toBe('task')
    vi.advanceTimersByTime(CYCLE_MS)
    expect(glows.playing.value.a).toBe('habit')
    vi.advanceTimersByTime(CYCLE_MS)
    expect(glows.playing.value.a).toBe('quest')
    vi.advanceTimersByTime(GLOW_MS)
    expect(glows.playing.value.a).toBeUndefined()
    stop()
  })

  it('plays a set once however many check-ins carry it, and a new set after it', () => {
    const { glows, stop } = setup()
    glows.update([dot(['task'], 1)])
    vi.advanceTimersByTime(GLOW_MS)
    glows.update([dot(['task'], 1)])
    expect(glows.playing.value.a).toBeUndefined()
    glows.update([dot(['task'], 2)])
    expect(glows.playing.value.a).toBe('task')
    stop()
  })

  it('a missed check-in (an empty room for a moment) never replays a set', () => {
    const { glows, stop } = setup()
    glows.update([dot(['task'], 1)])
    vi.advanceTimersByTime(GLOW_MS)
    glows.update([])
    glows.update([dot(['task'], 1)])
    expect(glows.playing.value.a).toBeUndefined()
    stop()
  })

  it('a kind already waiting is not added again; one finished again while it plays, and a new kind, join the end', () => {
    const { glows, stop } = setup()
    glows.update([dot(['task', 'habit'], 1)])
    // While task plays and habit waits, both are finished again, then a routine.
    glows.update([dot(['habit', 'task', 'routine'], 2)])
    vi.advanceTimersByTime(CYCLE_MS)
    expect(glows.playing.value.a).toBe('habit')
    vi.advanceTimersByTime(CYCLE_MS)
    expect(glows.playing.value.a).toBe('task')
    vi.advanceTimersByTime(CYCLE_MS)
    expect(glows.playing.value.a).toBe('routine')
    vi.advanceTimersByTime(GLOW_MS)
    expect(glows.playing.value.a).toBeUndefined()
    stop()
  })

  it('a kind shown at an earlier check-in never glows again because a later set still carries it', () => {
    const { glows, stop } = setup()
    glows.update([dot(['task'], 1)])
    vi.advanceTimersByTime(GLOW_MS)
    glows.update([dot([['task', 1], 'habit'], 2)])
    expect(glows.playing.value.a).toBe('habit')
    vi.advanceTimersByTime(GLOW_MS)
    expect(glows.playing.value.a).toBeUndefined()
    stop()
  })

  it('with Celebrations off nothing glows, and a dot that left is forgotten', () => {
    const off = setup(false)
    off.glows.update([dot(['task'], 1)])
    expect(off.glows.playing.value.a).toBeUndefined()
    off.stop()
    const { glows, stop } = setup()
    glows.update([dot(['task'], 1)])
    glows.update([])
    expect(glows.playing.value.a).toBeUndefined()
    stop()
  })
})

describe('SPEC §5 Focus timer: telling the room what I finished', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const running = (): FocusState => ({ phase: 'work', round: 1, endsAt: Date.now() + 600_000, pausedMs: null }) as FocusState

  async function inRoom(state: FocusState | null) {
    const done = vi.fn(() => Promise.resolve())
    const scope = effectScope()
    const checkIns = scope.run(() =>
      useRoomCheckIns(ref(state), { canAsk: () => true, checkIn: () => Promise.resolve({ dots: [], together: false }), leave: () => Promise.resolve(), done }),
    )!
    await checkIns.report()
    return { checkIns, done, stop: () => scope.stop() }
  }

  it('what I finish close together goes out once, each kind once', async () => {
    const { checkIns, done, stop } = await inRoom(running())
    checkIns.noteDone('task')
    checkIns.noteDone('task')
    checkIns.noteDone('habit')
    await vi.advanceTimersByTimeAsync(2000)
    expect(done).toHaveBeenCalledTimes(1)
    expect(done).toHaveBeenCalledWith(['task', 'habit'])
    stop()
  })

  it('with no timer running, nothing is said', async () => {
    const { checkIns, done, stop } = await inRoom(null)
    checkIns.noteDone('task')
    await vi.advanceTimersByTimeAsync(2000)
    expect(done).not.toHaveBeenCalled()
    await nextTick()
    stop()
  })
})
