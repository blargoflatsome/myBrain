// SPEC §10 Assistant connector, Signing in: the protected resource metadata (RFC 9728) that names Supabase as the
// sign-in server for /mcp. Served at the well-known address and the one with /mcp appended.
import { resourceMetadata } from '../../src/assistant/connector/http'
import { connectorEnv } from '../connectorEnv'
import { messages } from '../../src/messages'

export default async (req: Request): Promise<Response> => {
  const env = connectorEnv()
  if (!env) return new Response(messages.assistantTools.notConfigured, { status: 500 })
  return Response.json(resourceMetadata(new URL(req.url).origin, env), {
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=3600' },
  })
}

export const config = { path: ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'] }
