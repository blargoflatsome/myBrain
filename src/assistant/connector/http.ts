// SPEC §10 Assistant connector, Signing in: the /mcp endpoint. A request needs an assistant's sign-in (an OAuth access
// token from Supabase, which carries client_id); without one it gets 401 pointing at the protected resource metadata,
// so the assistant knows where to sign in. Each request gets its own server (Streamable HTTP, no session).
import { createClient } from '@supabase/supabase-js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { supabaseDb, type ConnectorDb } from '@/assistant/connector/db'
import { createConnector, type Permissions } from '@/assistant/connector/server'
import { installDomShim } from '@/assistant/connector/domShim'

export interface ConnectorEnv {
  supabaseUrl: string
  supabaseAnonKey: string
}

/** Where the protected resource metadata lives, for this site. */
export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/mcp`

/** RFC 9728 protected resource metadata: this site's /mcp, signed in through Supabase's OAuth server. */
export function resourceMetadata(origin: string, env: ConnectorEnv) {
  return {
    resource: `${origin}/mcp`,
    resource_name: 'My Brain',
    authorization_servers: [`${env.supabaseUrl.replace(/\/$/, '')}/auth/v1`],
    bearer_methods_supported: ['header'],
  }
}

function unauthorized(origin: string, error?: string) {
  const details = [`resource_metadata="${resourceMetadataUrl(origin)}"`, ...(error ? [`error="${error}"`] : [])]
  return new Response(JSON.stringify({ error: error ?? 'unauthorized' }), {
    status: 401,
    headers: { 'content-type': 'application/json', 'www-authenticate': `Bearer ${details.join(', ')}` },
  })
}

/** Who is calling: the signed-in person and the assistant, checked against Supabase's signing keys. */
export interface Caller {
  userId: string
  clientId: string
  db: ConnectorDb
}

/** Reads and checks the sign-in. Null when it's missing, invalid, or not an assistant's (no client_id). */
export async function callerOf(req: Request, env: ConnectorEnv): Promise<Caller | null> {
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1]?.trim()
  if (!token) return null
  const client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await client.auth.getClaims(token)
  const claims = data?.claims as { sub?: string; client_id?: string } | undefined
  if (error || !claims?.sub || !claims.client_id) return null
  return { userId: claims.sub, clientId: claims.client_id, db: supabaseDb(client) }
}

/** My saved choice for this assistant; none saved means it may only see my things; null means disconnected. */
export async function permissionsOf(db: ConnectorDb): Promise<Permissions | null> {
  const rows = await db.call<{ can_write: boolean; can_delete: boolean; ended: boolean }[] | null>('assistant_grant')
  const g = rows?.[0]
  if (!g) return { canWrite: false, canDelete: false }
  if (g.ended) return null
  return { canWrite: g.can_write, canDelete: g.can_delete }
}

async function timeZoneOf(db: ConnectorDb): Promise<string> {
  const [profile] = await db.rows<{ timezone?: string }>('profiles')
  return profile?.timezone || 'UTC'
}

export async function handleMcp(req: Request, env: ConnectorEnv, find: typeof callerOf = callerOf): Promise<Response> {
  const origin = new URL(req.url).origin
  // No session and no server-sent stream: only POSTs carry messages.
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } })
  const caller = await find(req, env)
  if (!caller) return unauthorized(origin)
  const permissions = await permissionsOf(caller.db)
  // Disconnected on the Account page: the assistant has to sign in (and be allowed) again.
  if (!permissions) return unauthorized(origin, 'invalid_token')
  installDomShim()
  // SPEC §4 Inactive accounts: using My Brain from Claude keeps the account (the server writes at most hourly). Sent
  // alongside the time zone lookup so it adds no wait, and awaited so it finishes before the function can stop.
  const [timeZone] = await Promise.all([timeZoneOf(caller.db), caller.db.call('note_active').catch(() => {})])
  const server = createConnector(caller.db, () => ({ userId: caller.userId, timeZone, now: new Date() }), permissions)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(req)
}
