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

/** The most rows read from one table, so one call stays small. */
export const ROW_LIMIT = 2000

export function supabaseDb(client: SupabaseClient): ConnectorDb {
  return {
    async rows<T>(table: string, options: RowFilter = {}) {
      let q = client.from(table).select('*').is('deleted_at', null)
      if (options.since) q = q.gte(options.since.column, options.since.value)
      if (options.eq) q = q.eq(options.eq.column, options.eq.value)
      const { data, error } = await q.limit(ROW_LIMIT)
      if (error) throw new DbError(`${table}: ${error.message}`, error.code)
      return (data ?? []) as T[]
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
