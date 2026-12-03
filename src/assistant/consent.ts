// SPEC §10 Assistant connector, the consent page: Supabase's OAuth server sends me here with an authorization id
// after Google sign-in. My choice for the assistant is saved first, then Supabase hands it its sign-in.
import { serverCall } from '@/server/server'
import { siteOf } from '@/assistant/knownSites'

/** What the consent page shows: the assistant asking, with the site it sends me back to (its redirect address's
 *  host; '' if it has none), or nothing to ask (send the browser on). */
export type ConsentRequest = { ask: true; clientId: string; clientName: string; site: string } | { ask: false; redirectUrl: string }

export interface AssistantChoice {
  canWrite: boolean
  canDelete: boolean
}

/** Starting switches: See my things is always on; Add and change on; Delete off. */
export const DEFAULT_CHOICE: AssistantChoice = { canWrite: true, canDelete: false }

async function oauth() {
  const { supabase } = await import('@/lib/supabase')
  return supabase.auth.oauth
}

function redirectOf(data: unknown): string {
  const url = (data as { redirect_url?: unknown } | null)?.redirect_url
  if (typeof url !== 'string' || !url) throw new Error('no redirect')
  return url
}

/** Reads the request. An assistant I'd already allowed goes straight through with what I chose before. */
export async function loadConsent(authorizationId: string): Promise<ConsentRequest> {
  const { data, error } = await (await oauth()).getAuthorizationDetails(authorizationId)
  if (error || !data) throw error ?? new Error('no details')
  if (!('authorization_id' in data)) return { ask: false, redirectUrl: redirectOf(data) }
  const clientId = data.client.id
  if (await serverCall<boolean>('has_assistant_grant', { client: clientId })) {
    return { ask: false, redirectUrl: await approve(authorizationId) }
  }
  return { ask: true, clientId, clientName: data.client.name || '', site: siteOf(data.redirect_uri) }
}

async function approve(authorizationId: string): Promise<string> {
  const { data, error } = await (await oauth()).approveAuthorization(authorizationId, { skipBrowserRedirect: true })
  if (error) throw error
  return redirectOf(data)
}

/** Allow: save my choice, then let Supabase give the assistant its sign-in. Returns where the browser goes next. */
export async function allow(authorizationId: string, request: { clientId: string; clientName: string }, choice: AssistantChoice): Promise<string> {
  await serverCall('save_assistant_grant', {
    client: request.clientId,
    client_name: request.clientName,
    can_write: choice.canWrite,
    can_delete: choice.canDelete,
  })
  return approve(authorizationId)
}

/** Deny: the assistant is told no. */
export async function deny(authorizationId: string): Promise<string> {
  const { data, error } = await (await oauth()).denyAuthorization(authorizationId, { skipBrowserRedirect: true })
  if (error) throw error
  return redirectOf(data)
}
