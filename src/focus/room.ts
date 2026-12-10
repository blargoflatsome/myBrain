// SPEC §5 Focus timer, the quiet room: the server calls. Only anonymous dots ever come back.
import { serverCall } from '@/server/server'
import type { FocusPhase } from '@/focus/timer'

/** At most this many dots come back, however many are focusing (SPEC §5 Focus timer: kept small and calm). */
export const MAX_DOTS = 40

/** Someone else focusing now: a short id that changes every session, and when their part ends (ms). */
export interface RoomDot {
  id: string
  endsAt: number
  /** What that person finished lately, each kind once in the order they did it, with the counter of the set that added
   * it, so a screen plays only what's new since its last check-in (SPEC §5 Focus timer, 2026-12-10). */
  done?: { kind: DotKind; seq: number }[]
  /** The latest set's counter, so a screen plays a set once however many check-ins carry it. */
  seq?: number
}

/** The four things that colour a dot: only the kind is ever shared, never what it was. */
export type DotKind = 'task' | 'habit' | 'routine' | 'quest'
export const DOT_KINDS: readonly DotKind[] = ['task', 'habit', 'routine', 'quest']

export interface Room {
  dots: RoomDot[]
  /** This check-in counts for Focused together: I'm shown and someone else is there. */
  together: boolean
}

interface Answer {
  /** s: seconds until that person's part ends (kept short so a check-in stays small). */
  dots: { id: string; s: number; k?: DotKind[]; n?: number[]; q?: number }[]
  together: boolean
}

/**
 * Check in with my current part and see the room. The TV (SPEC §9) calls its own function, with its device key in
 * `extra`.
 */
export async function checkIn(part: { phase: FocusPhase; endsAt: number }, fn = 'focus_room', extra: Record<string, unknown> = {}): Promise<Room> {
  const args = { ...extra, p_phase: part.phase, p_ends_at: new Date(part.endsAt).toISOString() }
  const data = await serverCall<Partial<Answer> | null>(fn, args)
  const now = Date.now()
  const a = data ?? {}
  return {
    dots: (a.dots ?? []).slice(0, MAX_DOTS).map((d) => ({ id: d.id, endsAt: now + d.s * 1000, done: doneKinds(d), seq: d.q })),
    together: !!a.together,
  }
}

/** Leave the room (the timer stopped). If it fails, my dot fades by itself when my part's time is up. */
export async function leave(fn = 'focus_leave', extra?: Record<string, unknown>): Promise<void> {
  await serverCall(fn, extra).catch(() => {})
}

/** A dot's finished kinds, known kinds only, each with its set's counter (the latest one if the server left it out). */
function doneKinds(d: Answer['dots'][number]): RoomDot['done'] {
  return d.k?.map((kind, i) => ({ kind, seq: d.n?.[i] ?? d.q ?? 0 })).filter((x) => DOT_KINDS.includes(x.kind))
}

/** Say what I just finished, so the others' dots glow in its colour. Only works while I'm in the room. */
export async function done(kinds: DotKind[]): Promise<void> {
  await serverCall('focus_done', { p_kinds: kinds })
}

/** Where a dot sits, as percentages of the screen: from its id, on a ring around the time so it never covers it. */
export function dotPlace(id: string): { x: number; y: number } {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const angle = ((h >>> 0) % 360) * (Math.PI / 180)
  const reach = 0.7 + (((h >>> 9) % 100) / 100) * 0.25
  return { x: 50 + Math.cos(angle) * reach * 46, y: 50 + Math.sin(angle) * reach * 44 }
}

/** A dot glows softly for a few seconds after that person finishes a part. */
export const GLOW_MS = 4000
export function glowing(dot: RoomDot, now: number): boolean {
  return now >= dot.endsAt && now - dot.endsAt < GLOW_MS
}
