// Stands in for Supabase in browser tests: a signed-in session and canned server functions, with its rows on the
// in-memory server (src/tests/support/memoryServer.ts).
import type { Page, Request } from '@playwright/test'
import { loadEnv } from 'vite'
import { logPage } from './debug'
import { functionParams, latestFunctions } from '../../../../scripts/sql-functions.mjs'
import type { RowTypes, SyncTable } from '../../../sync/types'
import { answerRest } from '../../support/memoryRest'
import { MemoryServer, type Row } from '../../support/memoryServer'

const env = loadEnv('production', process.cwd(), 'VITE_')
const supabaseUrl = env.VITE_SUPABASE_URL || 'http://localhost:54321'
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

export const TEST_USER_ID = '11111111-1111-4111-8111-111111111111'

/** A row to seed: every field its type needs. Only the owner (me) and "not deleted" may be left out. */
export type SeedRow<T extends SyncTable> = Omit<RowTypes[T], 'deleted_at'> & { deleted_at?: string | null }

// The real server's functions and their parameters (supabase/migrations), read once.
let signatures: Map<string, { name: string; optional: boolean }[]> | null = null
/** Why the real server would refuse this call (an unknown function, or a parameter it doesn't take or needs), or null.
 *  The real server matches parameters by name exactly, so an extra one is refused, not ignored. */
export function rpcProblem(fn: string, args: Record<string, unknown>): string | null {
  if (!signatures) signatures = new Map([...latestFunctions()].map(([name, f]) => [name, functionParams(f.sql)]))
  const params = signatures.get(fn)
  if (!params) return `no server function ${fn}`
  const extra = Object.keys(args).filter((k) => !params.some((p) => p.name === k))
  const missing = params.filter((p) => !p.optional && !(p.name in args)).map((p) => p.name)
  if (!extra.length && !missing.length) return null
  return `${fn} would be refused: ${extra.length ? `takes no ${extra.join(', ')}` : ''}${extra.length && missing.length ? '; ' : ''}${missing.length ? `needs ${missing.join(', ')}` : ''}`
}

function fakeJwt() {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24 * 365
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: TEST_USER_ID, role: 'authenticated', aud: 'authenticated', exp })}.sig`
}

export class FakeSupabase {
  private readonly server = new MemoryServer(TEST_USER_ID)
  readonly tables = this.server.tables
  /** What the app uploaded and the server accepted. */
  readonly writes: { table: string; row: Row }[] = []

  constructor() {
    // Starter buckets, as the database creates them on sign-up (SPEC §5 The Vault).
    this.seed('vault_buckets', ['Shopping list', 'Restaurant reviews', 'Places to go'].map((name, position) => ({ id: `bucket-${position}`, name, position, checkable: position === 0 })))
    // The profile the database creates on first sign-in (SPEC §4), private by default.
    this.server.seed('profiles', [{
      id: 'profile-1',
      display_name: 'Test Person',
      bio: null,
      avatar_url: null,
      phone: '+1 555 010 0100',
      findable: true,
      share_availability: true,
      cancel_dropout_message: "Hi {{name}}, I'm sorry, but I can't make it to {{event}} on {{date}} at {{time}}. Sorry for the short notice!",
      cancel_event_message: "Hi {{name}}, I'm sorry, but I have to cancel {{event}} on {{date}} at {{time}}. Sorry for the short notice!",
      timezone: 'UTC',
      celebrations: 'full',
      evening_reminder_time: '21:00:00',
      deleted_at: null,
    }])
  }

  get profile() {
    return this.tables.profiles!.get('profile-1')!
  }

  /** Put rows on the "server" as if another device had saved them. A row the real server couldn't hold throws. */
  seed<T extends SyncTable>(table: T, rows: SeedRow<T>[]) {
    this.server.seed(table, rows.map((r) => ({ deleted_at: null, ...r }) as unknown as Row))
  }

  /** Sign the browser in as the test user and route all Supabase traffic here. */
  async install(page: Page) {
    logPage(page)
    const session = {
      access_token: fakeJwt(),
      refresh_token: 'fake-refresh',
      token_type: 'bearer',
      expires_in: 86400 * 365,
      expires_at: Math.floor(Date.now() / 1000) + 86400 * 365, // far ahead: tests move the clock forward
      user: { id: TEST_USER_ID, aud: 'authenticated', role: 'authenticated', email: 'test@example.invalid' },
    }
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key!)) localStorage.setItem(key!, value!)
      },
      [storageKey, JSON.stringify(session)],
    )
    // Trophies earned from the seeded history would otherwise arrive as a first-time alert in every test; tests act
    // as if this device had already worked them out (src/tests/e2e/trophies/trophies.spec.ts checks the first time).
    await page.addInitScript((uid) => localStorage.setItem(`my-brain:trophies-ready:${uid}`, '1'), TEST_USER_ID)
    // Tests reach into every Account section, so its groups start open here (the page itself opens only Your profile;
    // src/tests/e2e/account/account-layout.spec.ts checks that with fresh storage).
    if (this.openAccountGroups) {
      await page.addInitScript(() => {
        if (!localStorage.getItem('my-brain:account-open')) {
          localStorage.setItem('my-brain:account-open', JSON.stringify(['profile', 'settings', 'reminders', 'events', 'people', 'devices', 'data']))
        }
      })
    }

    await page.routeWebSocket(/\/realtime\/v1\//, () => {
      // Accept and stay silent: Realtime is covered by the sync engine's unit tests.
    })
    await page.route(/\/auth\/v1\//, (route) => route.fulfill({ json: session.user }))
    await page.route(/\/rest\/v1\//, (route) => route.fulfill(this.handle(route.request())))
  }

  private handle(req: Request) {
    const name = new URL(req.url()).pathname.split('/').pop()!
    const body = req.postDataJSON() as unknown
    if (req.url().includes('/rpc/')) return this.callFunction(name, (body ?? {}) as Record<string, unknown>)
    const { status, json } = answerRest(this.server, { method: req.method(), url: req.url(), headers: req.headers(), body })
    if (status >= 400) console.error(`FakeSupabase refused ${req.method()} ${name}: ${JSON.stringify(json)}`)
    else this.record(req.method(), name, body)
    return json === undefined ? { status, body: '' } : { status, json }
  }

  private record(method: string, table: string, body: unknown) {
    if (method === 'POST') (Array.isArray(body) ? body : [body]).forEach((b: Row) => this.writes.push({ table, row: { user_id: TEST_USER_ID, ...b } }))
    // The app quietly keeps the timezone in step on every start; only count edits the user made.
    if (method === 'PATCH' && Object.keys(body as Row).some((k) => k !== 'timezone')) this.writes.push({ table, row: { ...this.profile, ...(body as Row) } })
  }

  private callFunction(name: string, args: Record<string, unknown>) {
    if (this.failRpc) return { status: 503, json: { message: 'unavailable' } }
    this.rpcCalls.push(name)
    this.rpcArgs.push({ name, args })
    const problem = rpcProblem(name, args)
    if (problem) {
      this.rpcProblems.push(problem)
      console.error(`FakeSupabase: ${problem}`)
      return { status: 404, json: { code: 'PGRST202', message: problem } }
    }
    const code = this.rpcErrors[name]
    if (code) return { status: 400, json: { code, message: code } }
    const result = this.rpcResults[name]
    if (result === undefined) return { status: 204, body: '' }
    return { json: typeof result === 'function' ? (result as (a: Record<string, unknown>) => unknown)(args) : result }
  }

  /** Database functions the app called (for example delete_my_account). */
  rpcCalls: string[] = []
  /** Make database function calls fail, as if the server could not be reached. */
  failRpc = false
  /** Each database function call with its arguments. */
  rpcArgs: { name: string; args: Record<string, unknown> }[] = []
  /** Calls the real server would refuse (see rpcProblem). */
  rpcProblems: string[] = []
  /** What a database function returns: a value, or a function of its arguments. Unset = no content. */
  rpcResults: Record<string, unknown> = {}
  /** Make a database function fail with this Postgres error code (for example 28000, a TV that isn't paired). */
  rpcErrors: Record<string, string> = {}
  /** Start with every Account group and the Dashboard's More stats open (set false to see the page's own defaults). */
  openAccountGroups = true

  /** Remove every row from a table, as the server would after a delete. */
  clear(table: string) {
    this.tables[table]?.clear()
  }

  /** Change the stored profile, as another device would. */
  setProfile(changes: Record<string, unknown>) {
    this.server.save('profiles', [{ ...this.profile, ...changes }])
  }

  written(table: string) {
    return this.writes.filter((w) => w.table === table).map((w) => w.row)
  }

  /** The newest row the app saved to a table. */
  lastWrite(table: string) {
    return this.written(table).at(-1)
  }
}
