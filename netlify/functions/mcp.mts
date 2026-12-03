// SPEC §10 Assistant connector: the remote MCP server at /mcp. Everything is in src/assistant/connector/.
import { handleMcp } from '../../src/assistant/connector/http'
import { connectorEnv } from '../connectorEnv'
import { messages } from '../../src/messages'

export default async (req: Request): Promise<Response> => {
  const env = connectorEnv()
  if (!env) return new Response(messages.assistantTools.notConfigured, { status: 500 })
  try {
    return await handleMcp(req, env)
  } catch (err) {
    console.error(err)
    return Response.json({ jsonrpc: '2.0', error: { code: -32603, message: messages.assistantTools.problem }, id: null }, { status: 500 })
  }
}

export const config = { path: '/mcp' }
