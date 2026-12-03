// SPEC §10 Assistant connector: how the connector reaches my data. It runs on the server with the assistant's
// sign-in (my own user, so row-level security limits it to my rows); tests pass a fake.
import type { SupabaseClient } from '@supabase/supabase-js'

export interface ConnectorDb {
  /** My live (not deleted) rows of a table, optionally only rows whose `column` is on or after `since`. */
  rows<T>(table: string, options?: { since?: { column: string; value: string } }): Promise<T[]>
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
    async rows<T>(table: string, options: { since?: { column: string; value: string } } = {}) {
      let q = client.from(table).select('*').is('deleted_at', null)
      if (options.since) q = q.gte(options.since.column, options.since.value)
      const { data, error } = await q.limit(ROW_LIMIT)
      if (error) throw new Error(`${table}: ${error.message}`)
      return (data ?? []) as T[]
    },
    async save<T extends { id: string }>(table: string, rows: T[]) {
      if (!rows.length) return
      const { error } = await client.from(table).upsert(rows, { onConflict: 'id' })
      if (error) throw new Error(`${table}: ${error.message}`)
    },
    async call<T>(fn: string, args: Record<string, unknown> = {}) {
      const { data, error } = await client.rpc(fn, args)
      if (error) throw new Error(`${fn}: ${error.message}`)
      return data as T
    },
  }
}
