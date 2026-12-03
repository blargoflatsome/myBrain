import type { SupabaseClient } from '@supabase/supabase-js'
import { NetworkError, SYNC_TABLES, type Remote, type RowTypes, type SyncTable } from './types'

const PAGE = 1000

/** A failed request with no HTTP status means the server was never reached. */
function check(error: { message: string } | null, status: number) {
  if (!error) return
  if (!status || status >= 500 || /fetch|network/i.test(error.message)) throw new NetworkError(error.message)
  throw new Error(error.message)
}

/** Strip fields the server owns, so the device clock never decides them (SPEC §4, §7). */
function forUpload<T extends { created_at?: string; updated_at?: string }>(row: T) {
  const rest: Partial<T> = { ...row }
  delete rest.created_at
  delete rest.updated_at
  // Written only by the reminder job (SPEC §6).
  delete (rest as Record<string, unknown>).last_sent_at
  return rest
}

export function supabaseRemote(client: SupabaseClient): Remote {
  return {
    async upsert<T extends SyncTable>(table: T, row: RowTypes[T]) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new NetworkError()
      const { data, error, status } = await client.from(table).upsert(forUpload(row) as never).select().single()
      check(error, status)
      return data as RowTypes[T]
    },

    async upsertMany<T extends SyncTable>(table: T, rows: RowTypes[T][]) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new NetworkError()
      const { data, error, status } = await client.from(table).upsert(rows.map(forUpload) as never).select()
      check(error, status)
      return (data ?? []) as RowTypes[T][]
    },

    async pullSince<T extends SyncTable>(table: T, since: string | null) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new NetworkError()
      const rows: RowTypes[T][] = []
      for (let after: { updated_at: string; id: string } | null = null; ; ) {
        // Each page starts after the last row received (id breaks ties), not at a position: a row edited while the
        // download runs moves to the end, and paging by position would then skip the row that slid into its place.
        let query = client.from(table).select('*').order('updated_at').order('id').limit(PAGE)
        if (since) query = query.gte('updated_at', since)
        if (after) query = query.or(`updated_at.gt."${after.updated_at}",and(updated_at.eq."${after.updated_at}",id.gt."${after.id}")`)
        const { data, error, status } = await query
        check(error, status)
        const page = (data ?? []) as RowTypes[T][]
        rows.push(...page)
        const last = page.at(-1) as { updated_at?: string; id: string } | undefined
        if (page.length < PAGE || !last?.updated_at) return rows
        after = { updated_at: last.updated_at, id: last.id }
      }
    },

    subscribe(onChange) {
      const channel = client.channel('my-brain-sync')
      for (const table of SYNC_TABLES) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table))
      }
      channel.subscribe()
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
}
