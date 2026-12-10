// SPEC §5 Focus timer, the quiet room: a dot glows in a colour for what that person just finished. A set of kinds
// plays one colour after another, each kind once, in the order they happened. A lone kind glows for GLOW_MS; in a
// set each colour glows for CYCLE_MS. A later set joins the end of what's playing; a kind already waiting isn't added.
import { onScopeDispose, ref } from 'vue'
import { GLOW_MS, type DotKind, type RoomDot } from '@/focus/room'

export const CYCLE_MS = 2000

/** The glow of each kind, as an RGB triplet (warm, soft colours that read on black). Decoration only. */
export const KIND_RGB: Record<DotKind, string> = {
  task: '126 211 139',
  habit: '110 168 240',
  routine: '176 140 240',
  quest: '245 160 80',
}

export function useDotGlows(enabled: () => boolean) {
  /** The colour each dot shows right now, by dot id. */
  const playing = ref<Record<string, DotKind>>({})
  const seen = new Map<string, number>()
  const waiting = new Map<string, DotKind[]>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  function stopPlaying(id: string) {
    const rest = { ...playing.value }
    delete rest[id]
    playing.value = rest
  }

  function next(id: string) {
    const queue = waiting.get(id) ?? []
    const kind = queue.shift()
    if (!kind) {
      waiting.delete(id)
      timers.delete(id)
      stopPlaying(id)
      return
    }
    playing.value = { ...playing.value, [id]: kind }
    timers.set(id, setTimeout(() => next(id), queue.length ? CYCLE_MS : GLOW_MS))
  }

  /** Call with each answer from the room: plays every new set once, and forgets dots that left. */
  function update(dots: RoomDot[]) {
    const here = new Set(dots.map((d) => d.id))
    for (const id of [...seen.keys()]) {
      if (here.has(id)) continue
      seen.delete(id)
      waiting.delete(id)
      clearTimeout(timers.get(id))
      timers.delete(id)
      stopPlaying(id)
    }
    for (const d of dots) {
      if (!d.kinds?.length || d.seq === undefined || d.seq <= (seen.get(d.id) ?? 0)) continue
      seen.set(d.id, d.seq)
      if (!enabled()) continue
      const queue = waiting.get(d.id) ?? []
      for (const k of d.kinds) if (playing.value[d.id] !== k && !queue.includes(k)) queue.push(k)
      waiting.set(d.id, queue)
      if (!timers.has(d.id)) next(d.id)
    }
  }
  onScopeDispose(() => timers.forEach((t) => clearTimeout(t)))
  return { playing, update }
}
