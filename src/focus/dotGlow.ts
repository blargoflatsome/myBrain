// SPEC §5 Focus timer, the quiet room: a dot glows in a colour for what that person just finished. What's new since
// this screen's last check-in plays one colour after another, each kind once, in the order they happened. A lone kind glows for GLOW_MS; in a
// set each colour glows for CYCLE_MS. A later set joins the end of what's playing; a kind already waiting isn't added
// (one playing is: it was finished again).
import { onScopeDispose, ref } from 'vue'
import { GLOW_MS, type DotKind, type RoomDot } from '@/focus/room'

export const CYCLE_MS = 2000
/** How long a dot's played counter is kept after it leaves the room (a missed check-in empties it for a moment). */
const FORGET_MS = 5 * 60_000

/** The glow of each kind, as comma-separated RGB for rgb()/rgba() (the TV's Chrome 63 reads only commas). Warm, soft
 * colours that read on black. Decoration only. */
export const KIND_RGB: Record<DotKind, string> = {
  task: '126, 211, 139',
  habit: '110, 168, 240',
  routine: '176, 140, 240',
  quest: '245, 160, 80',
}

export function useDotGlows(enabled: () => boolean) {
  /** The colour each dot shows right now, by dot id. */
  const playing = ref<Record<string, DotKind>>({})
  /** The last set counter played for each dot, and when it was last in the room (kept a while so a missed check-in never replays it). */
  const seen = new Map<string, { seq: number; at: number }>()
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
    const at = Date.now()
    for (const [id, entry] of [...seen]) {
      if (here.has(id)) {
        entry.at = at
        continue
      }
      if (at - entry.at > FORGET_MS) seen.delete(id)
      waiting.delete(id)
      clearTimeout(timers.get(id))
      timers.delete(id)
      stopPlaying(id)
    }
    for (const d of dots) {
      const last = seen.get(d.id)?.seq ?? 0
      if (!d.done?.length || d.seq === undefined || d.seq <= last) continue
      seen.set(d.id, { seq: d.seq, at })
      if (!enabled()) continue
      // Only kinds added since the set this screen last played: one already shown never glows again for a later set,
      // but one finished again does, even while that colour is playing (it joins the end, unless already waiting).
      const queue = waiting.get(d.id) ?? []
      for (const { kind, seq } of d.done) if (seq > last && !queue.includes(kind)) queue.push(kind)
      waiting.set(d.id, queue)
      if (!timers.has(d.id)) next(d.id)
    }
  }
  onScopeDispose(() => timers.forEach((t) => clearTimeout(t)))
  return { playing, update }
}
