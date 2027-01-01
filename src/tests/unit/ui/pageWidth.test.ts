import { describe, expect, it } from 'vitest'
import { columnsIn } from '@/ui/pageWidth'

// SPEC §2 Columns.
describe('columnsIn', () => {
  it('goes from one to three columns as the window widens, never more', () => {
    expect([767, 1180, 1600, 5000].map((w) => columnsIn(w, 1400))).toEqual([1, 2, 3, 3])
  })
  it('fits two on an upright iPad, where the bottom tabs replace the side menu, and on the bigger one beside it', () => {
    expect([768, 820, 1023, 1024].map((w) => columnsIn(w, 1180))).toEqual([2, 2, 2, 2])
  })
  it('counts the capped width, so a low, wide window gets fewer', () => {
    expect([900, 650, 500].map((h) => columnsIn(2200, h))).toEqual([3, 2, 1])
  })
})
