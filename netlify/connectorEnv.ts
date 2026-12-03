// SPEC §10 Assistant connector: the Supabase address and public (anon) key, from the same Netlify variables the app
// is built with. The connector needs no secret key: it acts with the assistant's own sign-in.
import type { ConnectorEnv } from '../src/assistant/connector/http'

export function connectorEnv(): ConnectorEnv | null {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY
  return supabaseUrl && supabaseAnonKey ? { supabaseUrl, supabaseAnonKey } : null
}
