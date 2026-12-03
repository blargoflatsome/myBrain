/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  /** SPEC §10: Claude's OAuth client id (public, not a secret); unset hides Connect Claude. */
  readonly VITE_CLAUDE_CLIENT_ID?: string
}
