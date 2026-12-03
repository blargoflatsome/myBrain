// The pictures for Help and the home page (SPEC §5 Home page and Help). Each is saved as public/help/<name>.webp.
// Help pictures have a highlight ring around what to tap; home page pictures (home-*) don't.
import type { Locator, Page } from '@playwright/test'
import type { FakeSupabase } from '../../src/tests/e2e/support/fakeSupabase'
import { messages as msg } from '../../src/messages'
import { DAY, FRIEND, ROUTINE } from './sample'
import { TEST_USER_ID } from '../../src/tests/e2e/support/fakeSupabase'

export type Shot = AppShot | DrawingShot

/** A screenshot of the app. */
export interface AppShot {
  name: string
  path: string
  seed?: (server: FakeSupabase) => void
  /** Open every Account group (the page itself opens only Your profile). */
  accountOpen?: boolean
  /** Anything to do before the picture: open a window, wait for something. */
  ready?: (page: Page) => Promise<void>
  /** What the highlight ring goes around. */
  ring?: (page: Page) => Locator
}

/** A drawing instead of a screenshot, for what the app can't show (the browser's own menus): an HTML file in
 *  scripts/help-images that draws its own rings. */
export interface DrawingShot {
  name: string
  drawing: string
}

const openCapture = async (page: Page, text?: string) => {
  await page.getByTestId('capture-button').click()
  const box = page.getByRole('dialog', { name: msg.capture.windowLabel })
  await box.getByRole('textbox').first().waitFor()
  if (text) await box.getByRole('textbox').first().fill(text)
}
const waitFor = (text: string) => async (page: Page) => {
  await page.getByText(text).first().waitFor()
}

export const SHOTS: Shot[] = [
  // ---------- Help ----------
  { name: 'help-getting-around', path: '/tasks', ready: async (p) => { await p.getByTestId('bottom-tabs').getByRole('button', { name: msg.nav.more }).click(); await p.getByTestId('more-sheet').waitFor() }, ring: (p) => p.getByTestId('more-sheet') },
  { name: 'help-install', drawing: 'install.html' },
  { name: 'help-capture', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('capture-button') },
  { name: 'help-orphans', path: '/orphans', ready: waitFor('Call the dentist'), ring: (p) => p.getByRole('button', { name: 'Task', exact: true }).locator('..') },
  { name: 'help-tasks', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('new-task') },
  { name: 'help-priority', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('task-t1').getByTestId('task-priority') },
  { name: 'help-habits', path: '/habits', ready: waitFor('Take meds'), ring: (p) => p.getByRole('button', { name: 'Mark Take meds done' }) },
  { name: 'help-routines', path: '/routines', ready: waitFor('Morning'), ring: (p) => p.getByRole('button', { name: msg.routines.start }).first() },
  { name: 'help-calendar', path: '/calendar', ready: waitFor('November 2026'), ring: (p) => p.getByRole('button', { name: msg.calendar.newEvent }) },
  { name: 'help-inviting', path: `/calendar?date=2026-11-14&event=e2`, ready: async (p) => { await p.getByTestId('calendar-item').getByRole('button', { name: msg.calendar.view.edit }).click(); const d = p.getByRole('dialog').last(); await d.getByTestId('event-people').waitFor() }, ring: (p) => p.getByTestId('event-people').locator('summary') },
  { name: 'help-scheduling', path: `/calendar?date=2026-11-14&event=e2`, seed: (server) => {
      server.rpcResults.my_connections = [{ friend_id: FRIEND, display_name: 'Jo Park', avatar_url: null, since: '2026-11-01T00:00:00Z' }]
      server.rpcResults.event_people = [{ invite_id: 'inv-jo', name: 'Jo Park', email: null, phone: null, response: 'yes', is_me: false, user_id: FRIEND, optional: false }]
      const shares = (user_id: string) => ({ user_id, timezone: 'America/New_York', kind: 'shares', weekday: null, start_date: null, start_time: null, end_date: null, end_time: null, repeat: null, busy: false, level: null })
      server.rpcResults.free_busy = [shares(FRIEND), shares(TEST_USER_ID), { ...shares(FRIEND), kind: 'rule', weekday: 6, start_time: '18:00:00', end_time: '23:00:00', busy: true, level: 'busy' }]
    }, ready: async (p) => {
      await p.getByTestId('calendar-item').getByRole('button', { name: msg.calendar.view.edit }).click()
      const d = p.getByRole('dialog').last()
      const fold = d.getByTestId('event-schedule')
      if (!(await fold.evaluate((x) => (x as HTMLDetailsElement).open))) await fold.locator('summary').click()
      await d.getByTestId('find-a-time-button').click()
      await d.getByTestId('suggested-time').first().waitFor()
    }, ring: (p) => p.getByTestId('find-a-time') },
  { name: 'help-connections', path: '/connections', ring: (p) => p.getByLabel(msg.connections.askLabel) },
  { name: 'help-vault', path: '/vault', ready: waitFor('Books to read'), ring: (p) => p.getByRole('button', { name: /^Books to read/ }) },
  { name: 'help-journal', path: '/journal', ready: async (p) => { await p.getByTestId('journal-writing').waitFor() }, ring: (p) => p.getByTestId('journal-writing') },
  { name: 'help-journal-lock', path: '/account', accountOpen: true, ready: async (p) => { await p.getByTestId('journal-lock').waitFor() }, ring: (p) => p.getByTestId('journal-lock') },
  { name: 'help-quests', path: '/quests', ready: waitFor('Repot the basil'), ring: (p) => p.getByRole('button', { name: msg.quests.pick }) },
  { name: 'help-focus', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('focus-open') },
  { name: 'help-breathe', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('breathe-open').locator('visible=true') },
  { name: 'help-cheers', path: '/cheers', seed: (server) => {
      const post = (id: string, kind: string, body: string, created_at: string) => ({ id, kind, body, created_at, mine: false, my_reaction: null, got_this: null, proud: null, strength: null, celebrate: null })
      server.rpcResults.cheer_feed = [
        post('c1', 'did_it', 'I finally called the dentist!', '2026-11-10T13:20:00Z'),
        post('c2', 'stuck', '', '2026-11-10T12:40:00Z'),
        { ...post('c3', 'did_it', 'I did an ugh quest!', '2026-11-10T10:00:00Z'), my_reaction: 'celebrate' },
      ]
    }, ready: async (p) => { await p.getByTestId('cheer-post').first().waitFor() }, ring: (p) => p.getByTestId('cheer-post').first().getByRole('group') },
  { name: 'help-dashboard', path: '/', ready: async (p) => { await p.getByTestId('postit').first().waitFor() }, ring: (p) => p.getByTestId('dash-postits') },
  { name: 'help-trophies', path: '/', ready: async (p) => { await p.getByTestId('dash-trophies').waitFor() }, ring: (p) => p.getByTestId('dash-trophies') },
  { name: 'help-alerts', path: '/tasks', ready: async (p) => { await waitFor('Pay rent')(p); await p.getByTestId('alerts-count').waitFor(); await p.getByTestId('alerts-bell').click(); await p.getByTestId('alert').first().waitFor() }, ring: (p) => p.getByTestId('alerts-list') },
  { name: 'help-reminders', path: '/account', accountOpen: true, ready: async (p) => { await p.getByTestId('notification-settings').waitFor() }, ring: (p) => p.getByTestId('notification-settings') },
  { name: 'help-search', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByRole('button', { name: msg.search.open }) },
  { name: 'help-offline', path: '/tasks', ready: waitFor('Pay rent'), ring: (p) => p.getByTestId('sync-indicator') },
  {
    name: 'help-tv', path: '/account', accountOpen: true,
    seed: (s) => { s.rpcResults.my_paired_devices = () => [{ id: 'dddddddd-0000-4000-8000-000000000001', name: 'TV', created_at: '2026-11-20T15:00:00Z', last_seen_at: '2026-11-26T14:00:00Z' }] },
    ready: async (p) => { await p.getByTestId('paired-device').waitFor() }, ring: (p) => p.getByTestId('pair-tv-form'),
  },
  {
    name: 'help-assistant', path: '/account', accountOpen: true,
    seed: (s) => {
      s.rpcResults.my_assistants = () => [{ client_id: 'claude-client', client_name: 'Claude', can_write: true, can_delete: false, created_at: '2026-11-30T12:00:00Z' }]
      s.rpcResults.my_assistant_actions = () => [
        { client_id: 'claude-client', tool: 'create_task', summary: 'Added the task “Call the dentist”', created_at: '2026-11-26T14:02:00Z' },
        { client_id: 'claude-client', tool: 'check_in_habit', summary: 'Checked in “Take meds”', created_at: '2026-11-26T14:01:00Z' },
      ]
    },
    ready: async (p) => { await p.getByTestId('connected-assistant').waitFor() }, ring: (p) => p.getByTestId('connected-assistant'),
  },
  { name: 'help-data', path: '/account', accountOpen: true, ready: async (p) => { await p.getByTestId('data-export').waitFor() }, ring: (p) => p.getByTestId('data-export') },

  // ---------- Home page ----------
  { name: 'home-capture', path: '/tasks', ready: async (p) => { await waitFor('Pay rent')(p); await openCapture(p, 'Call Mom back about Sunday') } },
  { name: 'home-tasks', path: '/tasks', ready: waitFor('Pay rent') },
  { name: 'home-habits', path: '/habits', ready: waitFor('Take meds') },
  { name: 'home-routine', path: `/routines/${ROUTINE}/run`, ready: async (p) => { await p.getByTestId('current-step').waitFor() } },
  { name: 'home-calendar', path: `/calendar?date=${DAY}`, ready: waitFor('November 2026') },
  { name: 'home-vault', path: '/vault?bucket=b1', ready: waitFor('Dune') },
  { name: 'home-journal', path: '/journal', ready: async (p) => { await p.getByTestId('journal-writing').waitFor() } },
  { name: 'home-quests', path: '/quests', ready: async (p) => { await waitFor('Repot the basil')(p); await p.getByRole('button', { name: msg.quests.pick }).click(); await p.getByText(/^Past you (thought|left)/).waitFor() } },
  { name: 'home-dashboard', path: '/', ready: async (p) => { await p.getByTestId('postit').first().waitFor() } },
]
