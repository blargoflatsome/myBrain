// SPEC §10 Assistant connector: Connected assistants on the Account page. My choices live in assistant_grants
// (reached through server functions); Disconnect also ends the assistant's sign-in at Supabase.
import { serverCall, serverList } from '@/server/server'

export interface ConnectedAssistant {
  client_id: string
  client_name: string
  can_write: boolean
  can_delete: boolean
  created_at: string
}

export const myAssistants = () => serverList<ConnectedAssistant>('my_assistants')

/** One change an assistant made (SPEC §10 Rules), from the last 30 days. */
export interface AssistantAction {
  client_id: string
  tool: string
  summary: string
  created_at: string
}

export const myAssistantActions = () => serverList<AssistantAction>('my_assistant_actions')

/** Ends my choice (the connector refuses its next call), then its sign-in at Supabase. */
export async function disconnectAssistant(clientId: string): Promise<void> {
  await serverCall<void>('disconnect_assistant', { client: clientId })
  // The choice is already ended, so a failure here still leaves the assistant refused; it's only logged.
  try {
    const { supabase } = await import('@/lib/supabase')
    const { error } = await supabase.auth.oauth.revokeGrant({ clientId })
    if (error) console.error(error)
  } catch (err) {
    console.error(err)
  }
}
