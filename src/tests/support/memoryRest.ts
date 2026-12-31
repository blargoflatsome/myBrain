// Answers Supabase's table requests (/rest/v1/<table>) from a MemoryServer, so the real supabase-js client can be used
// in tests: through Playwright's routes (e2e/support/fakeSupabase.ts) or as the client's own fetch.
import { compare, Refusal, type MemoryServer, type Row } from './memoryServer'

export interface RestRequest {
  method: string
  url: string
  /** Names in lower case. */
  headers: Record<string, string>
  body?: unknown
}
export interface RestAnswer {
  status: number
  /** Left out when there is nothing to send back. */
  json?: unknown
}

/** Supabase never sends more rows than this in one answer. */
const MAX_ROWS = 1000
const STATUS: Record<string, number> = { '42501': 403, 'PGRST205': 404, 'PGRST116': 406 }

/** What the server answers. A refusal is an answer too, with Supabase's error code. */
export function answerRest(server: MemoryServer, req: RestRequest): RestAnswer {
  try {
    return answer(server, req)
  } catch (err) {
    if (err instanceof Refusal) return { status: STATUS[err.code] ?? 400, json: { code: err.code, message: err.message } }
    throw err
  }
}

function answer(server: MemoryServer, { method, url, headers, body }: RestRequest): RestAnswer {
  const { pathname, searchParams: params } = new URL(url)
  const table = pathname.split('/').pop()!
  const single = (headers.accept ?? '').includes('vnd.pgrst.object')
  const send = (rows: Row[], status: number): RestAnswer => {
    if (single && rows.length !== 1) throw new Refusal('PGRST116', `JSON object requested, but ${rows.length} rows were found`)
    return { status, json: single ? rows[0] : rows }
  }
  const sendWritten = (rows: Row[], status: number) => ((headers.prefer ?? '').includes('return=representation') ? send(rows, status) : { status })

  if (method === 'GET') {
    const limit = Math.min(Number(params.get('limit') ?? MAX_ROWS), MAX_ROWS)
    const order = (params.get('order') ?? '').split(',').filter(Boolean).map((o) => {
      const [column, ...how] = o.split('.')
      if (how.some((h) => h !== 'asc')) throw new Error(`memoryRest can't sort by ${o}`)
      return column!
    })
    return send(server.read(table, { where: filters(params), order, limit, offset: Number(params.get('offset') ?? 0) }).map(pick(params.get('select'))), 200)
  }
  if (method === 'POST') {
    const key = params.get('on_conflict') ?? 'id'
    const rows = (Array.isArray(body) ? body : [body]) as Row[]
    // A row without an id gets the one it replaces, or a new one from the database.
    const known = (row: Row) => server.read(table, { where: (r) => r[key] === row[key] })[0]?.id
    return sendWritten(server.save(table, rows.map((r) => (r.id ? r : { ...r, id: known(r) ?? crypto.randomUUID() }))), 201)
  }
  if (method === 'PATCH') {
    const changed = server.read(table, { where: filters(params) }).map((r) => ({ ...r, ...(body as Partial<Row>) }))
    return sendWritten(changed.length ? server.save(table, changed) : [], 204)
  }
  if (method === 'DELETE') {
    for (const row of server.read(table, { where: filters(params) })) server.tables[table]!.delete(row.id)
    return { status: 204 }
  }
  throw new Error(`memoryRest can't answer ${method} ${url}`)
}

function pick(select: string | null) {
  if (!select || select === '*') return (row: Row) => row
  const wanted = select.split(',')
  return (row: Row) => Object.fromEntries(wanted.map((k) => [k, row[k] ?? null])) as Row
}

type Test = (row: Row) => boolean
const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'columns', 'on_conflict']

/** The rows a query string asks for: every `column=op.value`, and `or=(...)` groups. */
function filters(params: URLSearchParams): Test {
  const tests = [...params].filter(([k]) => !NOT_FILTERS.includes(k)).map(([k, v]) => (k === 'or' || k === 'and' ? group(k, v) : condition(k, v)))
  return (row) => tests.every((t) => t(row))
}

/** `(a.op.value,and(b.op.value,...))` */
function group(kind: string, list: string): Test {
  const parts = list.slice(1, -1).match(/(?:"[^"]*"|\((?:"[^"]*"|[^")])*\)|[^,"(])+/g) ?? []
  const tests = parts.map((part) => {
    const inner = /^(and|or)(\(.*\))$/.exec(part)
    if (inner) return group(inner[1]!, inner[2]!)
    const dot = part.indexOf('.')
    return condition(part.slice(0, dot), part.slice(dot + 1))
  })
  return (row) => (kind === 'or' ? tests.some((t) => t(row)) : tests.every((t) => t(row)))
}

function condition(column: string, test: string): Test {
  const dot = test.indexOf('.')
  const op = test.slice(0, dot)
  const value = test.slice(dot + 1).replace(/^"(.*)"$/, '$1')
  const against = (row: Row) => (row[column] == null ? NaN : compare(column, typeof row[column] === 'number' ? row[column] : String(row[column]), value))
  if (op === 'eq') return (row) => against(row) === 0
  if (op === 'gt') return (row) => against(row) > 0
  if (op === 'gte') return (row) => against(row) >= 0
  // Better to stop than to quietly send every row.
  throw new Error(`memoryRest doesn't know the filter ${column}=${test}`)
}
