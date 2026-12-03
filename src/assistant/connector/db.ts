// SPEC §10 Assistant connector: how the connector reaches my data. It runs on the server with the assistant's
// sign-in (my own user, so row-level security limits it to my rows); tests pass a fake.
import type { SupabaseClient } from '@supabase/supabase-js'

/** Which rows to read: only those whose column is on or after `since`, or equal to `eq`. */
export interface RowFilter {
  since?: { column: string; value: string }
  eq?: { column: string; value: string }
}

/** A server function or table refused: `code` is Postgres's (P0429 for a limit, SPEC §7). */
export class DbError extends Error {
  readonly code: string | undefined
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

export interface ConnectorDb {
  /** My live (not deleted) rows of a table, optionally filtered. */
  rows<T>(table: string, options?: RowFilter): Promise<T[]>
  /**
   * Save new rows of mine (each with its id, made here, and my user id). A row whose id is already there is written
   * over, as the app's sync does: only ids that come from a name (tags) can meet an old, deleted row and bring it back.
   */
  save<T extends { id: string }>(table: string, rows: T[]): Promise<void>
  /** One server function's answer. */
  call<T>(fn: string, args?: Record<string, unknown>): Promise<T>
}

/** Rows read per request: the most Supabase's API hands back at once (`max_rows` in supabase/config.toml). */
export const PAGE_SIZE = 1000

export function supabaseDb(client: SupabaseClient): ConnectorDb {
  return {
    // Every matching row, a page at a time in id order, so a big table is read whole rather than cut off unseen.
    async rows<T>(table: string, options: RowFilter = {}) {
      const all: T[] = []
      for (let from = 0; ; from += PAGE_SIZE) {
        let q = client.from(table).select('*').is('deleted_at', null)
        if (options.since) q = q.gte(options.since.column, options.since.value)
        if (options.eq) q = q.eq(options.eq.column, options.eq.value)
        const { data, error } = await q.order('id').range(from, from + PAGE_SIZE - 1)
        if (error) throw new DbError(`${table}: ${error.message}`, error.code)
        all.push(...((data ?? []) as T[]))
        if ((data?.length ?? 0) < PAGE_SIZE) return all
      }
    },
    async save<T extends { id: string }>(table: string, rows: T[]) {
      if (!rows.length) return
      const { error } = await client.from(table).upsert(rows, { onConflict: 'id' })
      if (error) throw new DbError(`${table}: ${error.message}`, error.code)
    },
    async call<T>(fn: string, args: Record<string, unknown> = {}) {
      const { data, error } = await client.rpc(fn, args)
      if (error) throw new DbError(`${fn}: ${error.message}`, error.code)
      return data as T
    },
  }
}
