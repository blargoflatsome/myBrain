import type { Locator, Page } from '@playwright/test'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'
import { LONG_WORD } from './longText'

export const RID = 'aaaaaaaa-0000-4000-8000-000000000001'
export const FRIEND = '22222222-2222-4222-8222-222222222222'

interface AppPage {
  name: string
  path: string
  /** What shows once the page and its data have arrived: something from the data, never a heading that is always there. */
  ready: (page: Page) => Locator
  /** What the server answers for this page alone. The rows every page shares are in pageSeeds.ts. */
  setup?: (server: { rpcResults: Record<string, unknown> }, page: Page) => void | Promise<void>
  /** Lists what I typed as plain text (formatted writing has its own test), so the security tests open it with hostile text (security.spec.ts seeds it). */
  showsTyped?: true
}

/**
 * Every page of the app, once. Each check of the whole app reads this list, so a new page is added here and nowhere
 * else; src/tests/unit/router/pages.test.ts fails when a route is missing. No runtime Playwright import: that unit
 * test reads this file too.
 */
export const PAGES: AppPage[] = [
  { name: 'Dashboard', path: '/', ready: (p) => p.getByTestId('dash-favorite').first(), showsTyped: true },
  { name: 'Tasks', path: '/tasks', ready: (p) => p.getByText('pay rent'), showsTyped: true },
  { name: 'Parent Task', path: '/tasks/t-parent', ready: (p) => p.getByTestId('step-row').first(), showsTyped: true },
  { name: 'Sub-task', path: '/steps/t-step1', ready: (p) => p.getByTestId('step-nav'), showsTyped: true },
  { name: 'Habits', path: '/habits', ready: (p) => p.getByText('Take meds').first(), showsTyped: true },
  { name: 'Routines', path: '/routines', ready: (p) => p.getByText('Morning').first(), showsTyped: true },
  { name: 'Routine run', path: `/routines/${RID}/run`, ready: (p) => p.getByTestId('current-step'), showsTyped: true },
  // Both seeded quests, the ordinary and the long one.
  { name: 'Quests', path: '/quests', ready: (p) => p.getByTestId('quest-title').nth(1), showsTyped: true },
  { name: 'Orphans', path: '/orphans', ready: (p) => p.getByText('call the dentist'), showsTyped: true },
  { name: 'Journal', path: '/journal', ready: (p) => p.getByTestId('journal-entry-2026-11-09') },
  { name: 'Vault', path: '/vault', ready: (p) => p.getByText('Books').first(), showsTyped: true },
  { name: 'Vault bucket', path: '/vault?bucket=b1', ready: (p) => p.getByText('Dune'), showsTyped: true },
  { name: 'Calendar', path: '/calendar', ready: (p) => p.locator('.cal-wrap').getByText('pay rent').first(), showsTyped: true },
  { name: 'Account', path: '/account', ready: (p) => p.getByTestId('saved-person').first() },
  {
    name: 'Connections',
    path: '/connections',
    ready: (p) => p.getByTestId('connection'),
    setup: (server) => {
      const at = '2026-11-09T12:00:00Z'
      server.rpcResults.my_connections = [{ friend_id: FRIEND, display_name: LONG_WORD, avatar_url: null, since: at }]
      server.rpcResults.incoming_connection_requests = [{ id: 'req-in', display_name: LONG_WORD, avatar_url: null, created_at: at }]
      server.rpcResults.sent_connection_requests = [{ id: 'req-out', contact: LONG_WORD, created_at: at }]
    },
  },
  {
    name: 'Connect link',
    path: '/connect/tok-long',
    ready: (p) => p.getByTestId('link-owner'),
    setup: (server) => void (server.rpcResults.preview_connect_link = [{ display_name: LONG_WORD, avatar_url: null, already_connected: false }]),
  },
  { name: 'Cheers', path: '/cheers', ready: (p) => p.getByTestId('cheer-post').first() },
  { name: 'Profile', path: `/people/${FRIEND}`, ready: (p) => p.getByTestId('profile-trophies') },
  { name: 'Tags', path: '/tags', ready: (p) => p.getByTestId('tag-row').first(), showsTyped: true },
  { name: 'Help', path: '/help', ready: (p) => p.getByTestId('help-topic').first() },
  { name: 'Capture page', path: '/capture', ready: (p) => p.getByRole('heading', { name: msg.capture.typeHeading }) },
  { name: 'Welcome', path: '/welcome', ready: (p) => p.getByLabel(msg.welcome.phone) },
  { name: 'Privacy', path: '/privacy', ready: (p) => p.getByRole('heading', { level: 1 }) },
  { name: 'Terms', path: '/terms', ready: (p) => p.getByRole('heading', { level: 1 }) },
  { name: 'Pair your TV', path: '/pair?code=Q7KM2P', ready: (p) => p.getByTestId('pair-code') },
  // The TV page is its own app (SPEC §9), not a route of this one.
  { name: 'TV pairing', path: '/tv/', ready: (p) => p.getByTestId('tv-code') },
  {
    name: 'Assistant consent',
    path: '/oauth/consent?authorization_id=a-long',
    ready: (p) => p.getByTestId('consent-allow'),
    setup: async (server, page) => {
      server.rpcResults.has_assistant_grant = false
      await page.route('**/auth/v1/oauth/authorizations/a-long', (route) =>
        route.fulfill({ json: { authorization_id: 'a-long', redirect_uri: 'https://a-really-long-assistant-site-name-that-someone-registered.example.com/callback', scope: 'email', client: { id: 'c-new', name: LONG_WORD, uri: '', logo_uri: '' }, user: { id: 'u', email: 'e' } } }),
      )
    },
  },
  {
    name: 'Guest answer',
    path: '/rsvp/inv-carol/tok-carol',
    ready: (p) => p.getByRole('heading', { name: 'Birthday party' }),
    setup: (server) => void (server.rpcResults.guest_invite = [
      { host_name: 'Alice Able', guest_name: 'Carol', title: 'Birthday party', notes: `Bring games ${LONG_WORD}`, start_date: '2026-11-20', start_time: '19:00:00', end_date: '2026-11-20', end_time: '22:00:00', repeat: 'never', timezone: 'America/New_York', response: 'pending', cancelled: false },
    ]),
  },
  { name: 'Page not found', path: '/no-such-page', ready: (p) => p.getByRole('heading', { name: msg.notFound.heading, level: 1 }) },
]

/** Routes left out of PAGES on purpose: the path as the router has it, and why. */
export const NOT_CHECKED: Record<string, string> = {}
