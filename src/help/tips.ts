// SPEC §5 Tips in the footer: one tip per page, never the same twice in a row, every tip once before any repeats
// (on this device).

export interface TipState {
  /** Tips shown since the last full round. */
  seen: number[]
  /** The tip shown last. */
  last: number | null
}

/** The next tip to show, and what's remembered after it. `random` picks from [0, 1), like Math.random. */
export function nextTip(count: number, state: TipState, random: () => number = Math.random): { tip: number; state: TipState } {
  if (count <= 0) return { tip: -1, state }
  const fresh = (seen: number[]) => Array.from({ length: count }, (_, i) => i).filter((i) => !seen.includes(i) && (count === 1 || i !== state.last))
  let seen = state.seen.filter((i) => i < count)
  let choices = fresh(seen)
  // A full round done: start another (still never the one just shown).
  if (!choices.length) {
    seen = []
    choices = fresh(seen)
  }
  const tip = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!
  return { tip, state: { seen: [...seen, tip], last: tip } }
}
