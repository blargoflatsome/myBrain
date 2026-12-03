import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseDb } from '@/assistant/connector/db'

// Supabase's API hands back at most this many rows a request (`max_rows` in supabase/config.toml).
const API_MAX_ROWS = 1000

/** A stand-in for Supabase's API that, like the real one, hands back at most API_MAX_ROWS rows a request. */
function apiWith(rows: { id: string }[]) {
  const builder = (from = 0, to = Infinity) => ({
    select: () => builder(from, to),
    is: () => builder(from, to),
    gte: () => builder(from, to),
    eq: () => builder(from, to),
    order: () => builder(from, to),
    range: (f: number, t: number) => builder(f, t),
    limit: (n: number) => builder(from, from + n - 1),
    then: (done: (r: { data: unknown[]; error: null }) => void) => done({ data: rows.slice(from, Math.min(to + 1, from + API_MAX_ROWS)), error: null }),
  })
  return { from: () => builder() } as unknown as SupabaseClient
}

describe('SPEC §10 Assistant connector: reading my rows', () => {
  it('a table bigger than one page is read whole, so an old open task is still found', async () => {
    const rows = Array.from({ length: API_MAX_ROWS * 2 + 5 }, (_, i) => ({ id: String(i).padStart(6, '0') }))
    const read = await supabaseDb(apiWith(rows)).rows<{ id: string }>('tasks')
    expect(read).toHaveLength(rows.length)
    expect(read.at(-1)).toEqual(rows.at(-1))
  })
})
