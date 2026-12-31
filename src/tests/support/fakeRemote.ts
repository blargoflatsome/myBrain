// The server side of sync for unit tests: the in-memory server (memoryServer.ts) behind the app's Remote interface, with
// a switch for being offline and Realtime news from other devices.
import { NetworkError, type Remote, type RowTypes, type SyncTable } from '@/sync/types'
import { compare, MemoryServer, type Row } from './memoryServer'

export class FakeRemote implements Remote {
  online = true
  /** Rows uploaded, one by one or in a batch. */
  upserts = 0
  /** Upload requests that carried several rows. */
  batches = 0
  private readonly server = new MemoryServer()
  private readonly listeners = new Set<(table: SyncTable) => void>()
  readonly tables = this.server.tables as unknown as { [T in SyncTable]: Map<string, RowTypes[T]> }
  /** Ids the server refuses, alone or in a batch (a refused row fails its whole request, as in Postgres). */
  readonly refuse = this.server.refuse

  /** Refuse the next upload with this message. */
  set rejectNext(reason: string | null) {
    this.server.rejectNext = reason
  }

  private save<T extends SyncTable>(table: T, rows: RowTypes[T][]) {
    if (!this.online) throw new NetworkError()
    const stored = this.server.save(table, rows as unknown as Row[]) as unknown as RowTypes[T][]
    this.upserts += rows.length
    return stored
  }

  async upsert<T extends SyncTable>(table: T, row: RowTypes[T]): Promise<RowTypes[T]> {
    return this.save(table, [row])[0]!
  }

  async upsertMany<T extends SyncTable>(table: T, rows: RowTypes[T][]): Promise<RowTypes[T][]> {
    const stored = this.save(table, rows)
    this.batches += 1
    return stored
  }

  async pullSince<T extends SyncTable>(table: T, since: string | null): Promise<RowTypes[T][]> {
    if (!this.online) throw new NetworkError()
    const where = (r: Row) => !since || compare('updated_at', r.updated_at, since) >= 0
    return this.server.read(table, { where, order: ['updated_at', 'id'] }) as unknown as RowTypes[T][]
  }

  subscribe(onChange: (table: SyncTable) => void) {
    this.listeners.add(onChange)
    return () => this.listeners.delete(onChange)
  }

  /** Simulate another device writing directly to the server. */
  writeFromOtherDevice<T extends SyncTable>(table: T, row: RowTypes[T]) {
    this.server.save(table, [row as unknown as Row])
    this.listeners.forEach((l) => l(table))
  }
}
