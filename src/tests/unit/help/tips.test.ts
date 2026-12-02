import { describe, expect, it } from 'vitest'
import { nextTip, type TipState } from '@/help/tips'

describe('SPEC §5 Tips in the footer', () => {
  it('every tip shows once before any repeats, and never the same one twice in a row', () => {
    let state: TipState = { seen: [], last: null }
    const shown: number[] = []
    for (let n = 0; n < 12; n++) {
      const pick = nextTip(4, state, () => 0.99)
      shown.push(pick.tip)
      state = pick.state
    }
    for (const round of [shown.slice(0, 4), shown.slice(4, 8), shown.slice(8, 12)]) expect([...round].sort()).toEqual([0, 1, 2, 3])
    shown.forEach((tip, i) => i && expect(tip).not.toBe(shown[i - 1]))
  })

  it('one tip is shown every time; none means nothing to show', () => {
    expect(nextTip(1, { seen: [0], last: 0 }).tip).toBe(0)
    expect(nextTip(0, { seen: [], last: null }).tip).toBe(-1)
  })
})
