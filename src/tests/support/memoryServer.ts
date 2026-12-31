// The one in-memory stand-in for the database, behind both test fakes: FakeRemote (unit tests) and FakeSupabase
// (browser tests, through memoryRest.ts). It keeps the server rules the app leans on: the server sets the timestamps,
// an upload is saved whole or refused whole, and a column or value the real database doesn't take is refused here too.
// Other rules in supabase/migrations are checked by src/tests/db, and join this list once one has caused a bug.
import type { TaggedType } from '@/sync/types'
import { tableColumns } from '../../../scripts/sql-tables.mjs'

export type Row = Record<string, unknown> & { id: string }

/** Why the server said no: a Postgres error code and message, as Supabase reports them. */
export class Refusal extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'Refusal'
  }
}

const TAGGED: TaggedType[] = ['task', 'habit', 'routine', 'quest', 'vault_bucket']
let columns: Map<string, Set<string>> | null = null

/** Refuses a row the real database wouldn't hold, whoever writes it. */
function check(table: string, row: Record<string, unknown>) {
  const unknown = Object.keys(row).filter((k) => !columns!.get(table)!.has(k))
  if (unknown.length) throw new Refusal('PGRST204', `Could not find the '${unknown.join("', '")}' column of '${table}' in the schema cache`)
  const breaks = (rule: string) => new Refusal('23514', `new row for relation "${table}" violates check constraint "${rule}"`)
  if (table === 'habit_logs' && (row.status === 'completed') !== (row.completed_at != null)) throw breaks('habit_logs_check')
  if (table === 'item_tags' && !TAGGED.includes(row.item_type as TaggedType)) throw breaks('item_tags_item_type_check')
}

/** One table's rows by id. Every way in is checked, so a test can't put in a row the server couldn't hold. */
class Table extends Map<string, Row> {
  constructor(private readonly table: string) {
    super()
  }

  override set(id: string, row: Row) {
    check(this.table, row)
    return super.set(id, row)
  }
}

/** Orders two values of one column: times by the moment they mean, everything else as text or number. */
export function compare(column: string, a: unknown, b: unknown): number {
  const value = (v: unknown) => (column.endsWith('_at') && typeof v === 'string' ? Date.parse(v) : v) as string | number
  return value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0
}

export interface ReadOptions {
  where?: (row: Row) => boolean
  /** Columns to sort by, the first one first. Left out: any order, as in Postgres. */
  order?: string[]
  offset?: number
  limit?: number
}

export class MemoryServer {
  /** Every table in the migrations. */
  readonly tables: Record<string, Map<string, Row>>
  /** Ids the server refuses, alone or among others. */
  readonly refuse = new Set<string>()
  /** Refuse the next upload with this message. */
  rejectNext: string | null = null
  private clock = 0

  /** `userId`: who is signed in, the owner of rows that don't name one. */
  constructor(private readonly userId?: string) {
    columns ??= tableColumns()
    this.tables = Object.fromEntries([...columns.keys()].map((name) => [name, new Table(name)]))
  }

  /** Each write is a second later than the one before. */
  private now() {
    this.clock += 1
    return new Date(Date.UTC(2026, 10, 6, 12, 0, this.clock)).toISOString()
  }

  private table(name: string) {
    const table = this.tables[name]
    if (!table) throw new Refusal('PGRST205', `Could not find the table 'public.${name}' in the schema cache`)
    return table
  }

  /** Put whole rows on the server, as if they had been there all along (so they may bring their own timestamps).
   *  Throws when the database couldn't hold one. */
  seed(name: string, rows: Row[]): Row[] {
    const table = this.table(name)
    return rows.map((row) => {
      const now = this.now()
      const stored = { ...this.owner(), created_at: table.get(row.id)?.created_at ?? now, updated_at: now, ...row }
      table.set(row.id, stored)
      return { ...stored }
    })
  }

  /** The app's upload: all rows are saved, or none and it throws a Refusal. Returns the rows as stored. */
  save(name: string, rows: Row[]): Row[] {
    const table = this.table(name)
    // Only the server's nightly tidy writes the tally (SPEC §4 Keeping the database small).
    if (name === 'lifetime_tally') throw new Refusal('42501', 'permission denied for table lifetime_tally')
    const refused = rows.find((r) => this.refuse.has(r.id))
    if (refused) throw new Refusal('P0001', `refused ${refused.id}`)
    if (this.rejectNext) {
      const reason = this.rejectNext
      this.rejectNext = null
      throw new Refusal('P0001', reason)
    }
    // A field no row has keeps what the server holds; one that only some rows have is emptied on the others
    // (supabase-js names every field of the batch in one list).
    const blank = Object.fromEntries(rows.flatMap((r) => Object.keys(r)).map((k) => [k, null]))
    // Not like the database: it gives every row of a request the same moment, so rows uploaded together lose the order
    // they were added in on lists sorted by created_at (DECISIONS 2026-12-30). Match it once the app handles that.
    const stored = rows.map((row) => {
      const existing = table.get(row.id)
      const now = this.now()
      return { ...(existing ?? this.owner()), ...blank, ...row, created_at: existing?.created_at ?? now, updated_at: now }
    })
    stored.forEach((row) => check(name, row))
    stored.forEach((row) => table.set(row.id, row))
    return stored.map((row) => ({ ...row }))
  }

  read(name: string, { where = () => true, order = [], offset = 0, limit = Infinity }: ReadOptions = {}): Row[] {
    return [...this.table(name).values()]
      .filter(where)
      .sort((a, b) => order.reduce((found, column) => found || compare(column, a[column], b[column]), 0))
      .slice(offset, offset + limit)
      .map((row) => ({ ...row }))
  }

  private owner() {
    return this.userId ? { user_id: this.userId } : {}
  }
}
