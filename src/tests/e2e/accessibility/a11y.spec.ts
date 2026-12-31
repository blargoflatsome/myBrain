import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { openAttendees } from '../support/events'
import { FakeSupabase } from '../support/fakeSupabase'
import { isPhone, isSafari } from '../support/devices'
import { expectFocused } from '../support/focus'
import { goTo } from '../support/nav'
import { pairedTv, tvRoutine, tvSnapshot } from '../support/tv'
// Wording comes from the messages file, so changing a message never breaks a test.
import { messages as msg } from '../../../messages'
import { questRow } from '../../support/rows'

// SPEC §2: every screen meets WCAG 2.2 Level AA. axe checks every page and the main windows (dark only, SPEC §3).
// What axe can't check (keyboard order, meaning, zoom and reflow) is reviewed by hand and covered by other tests.
test.use({ timezoneId: 'America/New_York', locale: 'en-US' })
const NOW = new Date('2026-11-11T01:00:00Z') // Tue Nov 10 2026, 8:00 pm in New York
const RID = 'aaaaaaaa-0000-4000-8000-000000000001'
const FRIEND = '22222222-2222-4222-8222-222222222222'
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
let server: FakeSupabase

// Text people type is tested long, too (user rule): a long sentence, a paragraph, and an unbroken string (a pasted
// link) that can't wrap at spaces. Each kind of thing I can type gets one long example.
const LONG_LINE = 'Remember to call the insurance company about the claim from the car accident last spring before Friday'
const PARAGRAPH =
  'Past me wrote a whole paragraph here because some days need it. It goes on for a while, with several sentences, so the page has to wrap it nicely. Then it keeps going a little more, just to be sure nothing gets cut off or pushes the page sideways on a small phone.'
const LONG_WORD = 'https://example.com/a/really/long/link/that/someone/pasted/without/any/spaces/in/it/at/all?with=query&and=more'

function seedLong() {
  const day = '2026-11-10'
  server.seed('tasks', [{ id: 't-long', title: LONG_LINE, notes: `${PARAGRAPH}
${LONG_WORD}`, due_date: day, priority: 2, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:03Z' }])
  server.seed('habits', [{ id: 'h-long', title: LONG_LINE, notify_time: null, timer_minutes: null, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', current_streak: 12, best_streak: 40 }])
  server.seed('routines', [{ id: 'aaaaaaaa-0000-4000-8000-0000000000ff', title: LONG_LINE, notify_time: null, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01' }])
  server.seed('routine_steps', [{ id: '00000003-0000-4000-8000-000000000003', routine_id: RID, position: 2, title: LONG_WORD, start_date: '2026-11-01' }])
  server.seed('quests', [questRow({ id: 'q-long', title: LONG_LINE, details: `${PARAGRAPH} ${LONG_WORD}`, energy_level: 'needs_setup', time_bucket: 'half_day' })])
  server.seed('inbox', [{ id: 'i-long', body: `${PARAGRAPH} ${LONG_WORD}`, created_at: '2026-11-09T13:00:00Z' }])
  server.seed('people', [{ id: 'pe-long', name: LONG_LINE, email: 'areallylongemailaddressthatsomeonetypedwithoutanybreaksatall@example.com', phone: null }])
  server.seed('journal_entries', [
    { id: 'j8', date: '2026-11-08', body: `<p>${PARAGRAPH}</p><p>${LONG_WORD}</p>`, tomorrow: `<p>${LONG_WORD}</p>`, better_than_yesterday: false, stats: {}, auto: false, stats_final: true },
  ])
  server.seed('post_its', [{ id: 'p-long', body: `<p>${LONG_WORD}</p><p>${PARAGRAPH}</p>`, color: 'yellow', position: -1 }])
  server.seed('vault_buckets', [{ id: 'b-long', name: LONG_LINE, position: 6, checkable: false, starred: true }])
  server.seed('vault_items', [{ id: 'v-long', bucket_id: 'b-long', title: LONG_WORD, notes: PARAGRAPH, rating: 3, link: LONG_WORD, checked: false, created_at: '2026-11-09T12:30:00Z' }])
  server.seed('events', [{ id: 'e-long', title: LONG_LINE, notes: PARAGRAPH, start_date: day, start_time: null, end_date: day, end_time: null, repeat: 'never', reminder_minutes: null }])
  server.seed('tags', [{ id: 'tag-long', name: LONG_WORD.slice(0, 60) }])
  server.seed('notifications', [
    { id: 'nt1', kind: 'habit', item_id: null, title: 'Take meds', body: 'Reminder: Past you asked that you take your meds.', url: '/habits', local_date: day, sent_at: '2026-11-10T13:00:00Z' },
    { id: 'nt2', kind: 'event_message', item_id: null, title: LONG_LINE, body: `${PARAGRAPH} ${LONG_WORD}`, url: '/calendar', local_date: day, sent_at: '2026-11-10T14:00:00Z' },
  ])
  // Cheers (SPEC §5 Cheers): a pasted link and a long line as posts, and my own post with its counts.
  server.rpcResults.tv_pair_start = [{ code: 'Q7KM2P', secret: 'secret', expires_at: '2026-11-10T14:10:00Z' }]
  server.rpcResults.tv_pair_poll = [{ status: 'waiting', device_key: null }]
  // SPEC §10 Connected assistants: an assistant whose name is one unbroken string.
  server.rpcResults.my_assistants = [{ client_id: 'c-long', client_name: LONG_WORD, can_write: true, can_delete: false, created_at: '2026-11-09T12:00:00Z' }]
  server.rpcResults.my_assistant_actions = [{ client_id: 'c-long', tool: 'create_task', summary: `Added the task “${LONG_WORD}”`, created_at: '2026-11-09T12:30:00Z' }]
  server.rpcResults.cheer_feed = [
    { id: 'c1', kind: 'did_it', body: LONG_WORD, created_at: '2026-11-10T13:00:00Z', mine: false, my_reaction: null, got_this: null, proud: null, strength: null, celebrate: null },
    { id: 'c2', kind: 'did_it', body: LONG_LINE, created_at: '2026-11-10T12:00:00Z', mine: true, my_reaction: null, got_this: 3, proud: 1, strength: 0, celebrate: 2 },
    { id: 'c3', kind: 'stuck', body: '', created_at: '2026-11-10T11:00:00Z', mine: false, my_reaction: 'proud', got_this: null, proud: null, strength: null, celebrate: null },
  ]
  server.rpcResults.cheer_hidden = [{ id: 'h1', post_kind: 'did_it', post_body: LONG_WORD, created_at: '2026-11-09T13:00:00Z' }]
  server.seed('item_tags', [{ id: 'it-long', item_type: 'task', item_id: 't-long', tag_id: 'tag-long' }])
  // A connection's profile (SPEC §5 Profiles) with a name pasted as one unbroken string, and trophies at several levels.
  server.rpcResults.connection_profile = [{
    display_name: LONG_WORD,
    avatar_url: null,
    badges: [
      { kind: 'first_task', earned_at: '2026-11-01T00:00:00Z', levels: [] },
      { kind: 'habit_streak', earned_at: '2026-11-01T00:00:00Z', levels: [1, 2, 3, 4, 5, 6].map((d) => `2026-10-0${d}T00:00:00Z`) },
      { kind: 'journal_streak', earned_at: '2026-11-01T00:00:00Z', levels: ['2026-10-01T00:00:00Z', '2026-10-02T00:00:00Z', '2026-10-03T00:00:00Z'] },
      { kind: 'tasks_completed', earned_at: '2026-11-01T00:00:00Z', levels: ['2026-10-01T00:00:00Z'] },
    ],
    invited_events: [],
  }]
}

function seedData() {
  seedLong()
  const day = '2026-11-10'
  server.seed('tasks', [
    { id: 't1', title: 'pay rent', notes: 'before 5', due_date: day, priority: 3, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:01Z' },
    { id: 't2', title: 'email Sam', notes: null, due_date: day, priority: 1, status: 'done', source: 'manual', created_at: '2026-11-01T00:00:02Z' },
    // SPEC §5 Tasks, Sub-tasks: a Parent Task (t-parent) with open, scheduled and done steps.
    { id: 't-parent', title: 'Paint the room', notes: null, due_date: null, priority: 3, status: 'open', source: 'manual', created_at: '2026-11-01T00:00:04Z' },
    { id: 't-step1', title: 'Buy paint', notes: 'Eggshell', due_date: '2026-11-12', priority: 3, status: 'open', source: 'manual', parent_id: 't-parent', sort_order: 0, created_at: '2026-11-01T00:00:05Z' },
    { id: 't-step2', title: LONG_WORD, notes: null, due_date: null, priority: 3, status: 'open', source: 'manual', parent_id: 't-parent', sort_order: 1, created_at: '2026-11-01T00:00:06Z' },
    { id: 't-step3', title: 'Move the couch', notes: null, due_date: null, priority: 3, status: 'done', completed_at: '2026-11-09T12:00:00Z', source: 'manual', parent_id: 't-parent', sort_order: 2, created_at: '2026-11-01T00:00:07Z' },
  ])
  server.seed('habits', [
    { id: 'h1', title: 'Take meds', notify_time: '08:00', timer_minutes: 120, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01', current_streak: 3, best_streak: 5 },
    { id: 'h2', title: 'Run', notify_time: null, timer_minutes: null, weekdays: [1, 3, 5], start_date: '2026-11-01', current_streak: 0, best_streak: 2 },
  ])
  server.seed('routines', [{ id: RID, title: 'Morning', notify_time: '07:00', weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-11-01' }])
  server.seed('routine_steps', [
    { id: '00000001-0000-4000-8000-000000000001', routine_id: RID, position: 0, title: 'Brush teeth', start_date: '2026-11-01' },
    { id: '00000002-0000-4000-8000-000000000002', routine_id: RID, position: 1, title: 'Shower', start_date: '2026-11-01' },
  ])
  server.seed('quests', [questRow({ id: 'q1', title: 'Build a birdhouse', details: 'Use the scrap wood', energy_level: 'medicated', time_bucket: '2h' })])
  server.seed('inbox', [{ id: 'i1', body: 'call the dentist', created_at: '2026-11-09T12:00:00Z' }])
  server.seed('journal_entries', [
    { id: 'j9', date: '2026-11-09', body: '<p>A <strong>good</strong> day.</p>', tomorrow: '<p>Sleep early</p>', better_than_yesterday: true, stats: {}, auto: false, stats_final: true },
  ])
  server.seed('post_its', [
    { id: 'p1', body: '<p><strong>Call the vet</strong></p><ul><li><p>shots</p></li></ul>', color: 'yellow', position: 0 },
    { id: 'p2', body: '<p>Pink idea</p>', color: 'pink', position: 1 },
    { id: 'p3', body: '<p>Blue idea</p>', color: 'blue', position: 2 },
    { id: 'p4', body: '<p>Green idea</p>', color: 'green', position: 3 },
  ])
  server.seed('vault_buckets', [{ id: 'b1', name: 'Books', position: 5, checkable: true, starred: true }])
  server.seed('vault_items', [
    { id: 'v1', bucket_id: 'b1', title: 'Dune', notes: 'Recommended by Sam', rating: 4, link: 'example.com', checked: false },
    { id: 'v2', bucket_id: 'b1', title: 'Emma', notes: null, rating: null, link: null, checked: true },
    { id: 'v3', bucket_id: 'b1', title: '"Do you want a haircut? You have gorgeous hair" - a friend of Rae, who said it at the market on Saturday', notes: null, rating: null, link: null, checked: false, created_at: '2026-11-09T12:00:00Z' },
  ])
  server.seed('events', [
    { id: 'e1', title: 'Dentist', notes: null, start_date: day, start_time: '15:00:00', end_date: day, end_time: '16:00:00', repeat: 'never', reminder_minutes: 30 },
  ])
}

async function scan(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
  const problems = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    where: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n').slice(1).join(' ')}`),
  }))
  expect(problems, `${what}: ${JSON.stringify(problems, null, 2)}`).toEqual([])
}

const PAGES: [string, string, (page: Page) => Promise<void>][] = [
  ['Dashboard', '/', (p) => expect(p.getByTestId('dash-favorite').first()).toBeVisible()],
  ['Tasks', '/tasks', (p) => expect(p.getByText('pay rent')).toBeVisible()],
  ['Parent Task', '/tasks/t-parent', (p) => expect(p.getByTestId('step-row').first()).toBeVisible()],
  ['Sub-task', '/steps/t-step1', (p) => expect(p.getByTestId('step-nav')).toBeVisible()],
  ['Habits', '/habits', (p) => expect(p.getByText('Take meds').first()).toBeVisible()],
  ['Routines', '/routines', (p) => expect(p.getByText('Morning').first()).toBeVisible()],
  ['Routine run', `/routines/${RID}/run`, (p) => expect(p.getByTestId('current-step')).toBeVisible()],
  ['Quests', '/quests', (p) => expect(p.getByTestId('quest-title')).toHaveCount(2)],
  ['Orphans', '/orphans', (p) => expect(p.getByText('call the dentist')).toBeVisible()],
  ['Journal', '/journal', (p) => expect(p.getByTestId('journal-entry-2026-11-09')).toBeVisible()],
  ['Vault', '/vault', (p) => expect(p.getByText('Books').first()).toBeVisible()],
  ['Vault bucket', '/vault?bucket=b1', (p) => expect(p.getByText('Dune')).toBeVisible()],
  ['Calendar', '/calendar', (p) => expect(p.locator('.cal-wrap').getByText('pay rent').first()).toBeVisible()],
  ['Account', '/account', (p) => expect(p.getByRole('heading', { name: msg.profile.settingsHeading, level: 2 })).toBeVisible()],
  ['Connections', '/connections', (p) => expect(p.getByRole('heading', { name: msg.nav.connections, level: 1 })).toBeVisible()],
  ['Cheers', '/cheers', (p) => expect(p.getByTestId('cheer-post').first()).toBeVisible()],
  ['Profile', `/people/${FRIEND}`, (p) => expect(p.getByTestId('profile-trophies')).toBeVisible()],
  ['Tags', '/tags', (p) => expect(p.getByTestId('tag-row').first()).toBeVisible()],
  ['Help', '/help', (p) => expect(p.getByTestId('help-topic').first()).toBeVisible()],
  ['Capture page', '/capture', (p) => expect(p.getByRole('heading', { name: msg.capture.typeHeading })).toBeVisible()],
  ['Privacy', '/privacy', (p) => expect(p.getByRole('heading', { level: 1 })).toBeVisible()],
  ['Terms', '/terms', (p) => expect(p.getByRole('heading', { level: 1 })).toBeVisible()],
  ['Pair your TV', '/pair?code=Q7KM2P', (p) => expect(p.getByTestId('pair-code')).toBeVisible()],
  ['TV pairing', '/tv/', (p) => expect(p.getByTestId('tv-code')).toBeVisible()],
  ['Page not found', '/no-such-page', (p) => expect(p.getByRole('heading', { name: msg.notFound.heading, level: 1 })).toBeVisible()],
]

for (const scheme of ['dark'] as const) {
  test.describe(`Spec §2 WCAG 2.2 AA (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      server = new FakeSupabase()
      await server.install(page)
      seedData()
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.clock.install({ time: NOW })
    })

    for (const [name, path, ready] of PAGES) {
      test(`${name} page`, async ({ page }) => {
        await page.goto(path)
        await ready(page)
        await scan(page, name)
      })
    }

    test('TV dashboard and night screen, with long titles, also at 320 px', async ({ page }) => {
      const day = '2026-11-10'
      await pairedTv(page)
      server.rpcResults.tv_check = true
      server.rpcResults.tv_snapshot = tvSnapshot({
        tasks: [LONG_LINE, LONG_WORD, PARAGRAPH, 'done'].map((title, i) => ({ id: `t${i}`, title, due_date: day, status: i === 3 ? 'done' : 'open', completed_at: i === 3 ? '2026-11-10T20:00:00Z' : null, priority: 1, source: 'manual', deleted_at: null })),
        events: [{ id: 'e1', title: LONG_WORD, user_id: 'me', start_date: day, end_date: day, start_time: '21:00', end_time: '22:00', repeat: 'never', reminder_minutes: null, deleted_at: null }],
        routines: [tvRoutine(LONG_WORD, ['Step']).routine],
        routine_steps: tvRoutine(LONG_WORD, ['Step']).steps,
      })
      await page.goto('/tv/')
      await expect(page.getByTestId('tv-day-row').first()).toBeVisible()
      await scan(page, 'TV dashboard')
      await page.setViewportSize({ width: 320, height: 640 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      // Jumps to the night screen (the 15 minutes are proven in tv-page.spec.ts); stepping every second is too slow in Safari's engine.
      await page.clock.fastForward(15 * 60_000)
      await expect(page.getByTestId('tv-idle-next-title')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await scan(page, 'TV night screen')
    })

    test('TV routine full screen, with a long title and step, also at 320 px', async ({ page }) => {
      await pairedTv(page)
      server.rpcResults.tv_check = true
      const { routine, steps } = tvRoutine(LONG_WORD, [PARAGRAPH, LONG_LINE])
      server.rpcResults.tv_snapshot = tvSnapshot({ routines: [routine], routine_steps: steps })
      await page.goto('/tv/')
      await expect(page.getByTestId('tv-routine')).toBeVisible()
      await page.getByTestId('tv-routine').click()
      await expect(page.getByTestId('tv-current-step')).toBeVisible()
      await scan(page, 'TV routine')
      await page.setViewportSize({ width: 320, height: 640 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('TV Go on a Quest popup, with a long title and details, also at 320 px', async ({ page }) => {
      await pairedTv(page)
      server.rpcResults.tv_check = true
      server.rpcResults.tv_snapshot = tvSnapshot()
      server.rpcResults.tv_save_quest = null
      server.rpcResults.tv_quest_draw = { quests: [{ id: 'q1', title: LONG_WORD, details: `<p>${PARAGRAPH}</p><p>${LONG_LINE}</p>`, energy_level: 'fun', time_bucket: '2h', status: 'open', times_picked: 3, deleted_at: null }], tasks: [] }
      await page.goto('/tv/')
      await page.getByTestId('tv-quest-open').click()
      await page.getByTestId('tv-quest-pick').click()
      await expect(page.getByTestId('tv-quest-result')).toBeVisible()
      await scan(page, 'TV Go on a Quest')
      await page.setViewportSize({ width: 320, height: 640 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('TV Focus timer full screen, also at 320 px', async ({ page }) => {
      await pairedTv(page)
      server.rpcResults.tv_check = true
      server.rpcResults.tv_snapshot = tvSnapshot()
      server.rpcResults.tv_focus_room = { dots: [{ id: 'abc12345', s: 600 }], together: true }
      await page.goto('/tv/')
      await page.getByTestId('tv-focus-open').click()
      await expect(page.getByTestId('focus-dot')).toHaveCount(1)
      await scan(page, 'TV Focus timer')
      await page.setViewportSize({ width: 320, height: 640 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('Invite to event window on a profile', async ({ page }) => {
      await page.goto(`/people/${FRIEND}`)
      await page.getByRole('button', { name: msg.personProfile.invite }).click()
      await expect(page.getByTestId('invite-event-choice')).toBeVisible()
      await scan(page, 'Invite to event window')
    })

    test('Capture window, with the Habit form', async ({ page }) => {
      await page.goto('/habits')
      await expect(page.getByRole('heading', { name: msg.nav.habits, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: '+ Capture' }).click()
      await expect(page.getByRole('group', { name: msg.capture.whereHeading })).toBeVisible()
      await scan(page, 'Capture types')
      await page.getByRole('group', { name: msg.capture.whereHeading }).getByRole('button', { name: msg.search.type.habit, exact: true }).click()
      await scan(page, 'Capture habit')
      await page.getByRole('group', { name: msg.capture.whereHeading }).getByRole('button', { name: msg.postIts.label, exact: true }).click()
      await scan(page, 'Capture Post It')
    })

    test('Journal lock: the locked Journal, the Account card with a long passkey name, and the lock window', async ({ page }) => {
      // Locked on another device: the key row is enough for the locked screens (nothing here is decrypted).
      server.seed('journal_keys', [{ id: 'key-1', version: 1, kdf_salt: 'AAAAAAAAAAAAAAAAAAAAAA==', kdf_iterations: 600000, key_by_passphrase: 'AAAA', recovery_salt: 'AAAAAAAAAAAAAAAAAAAAAA==', key_by_recovery: 'AAAA' }])
      server.seed('journal_passkeys', [{ id: 'pk-1', credential_id: 'AAAA', name: LONG_WORD, prf_salt: 'AAAA', wrapped_key: 'AAAA' }])
      await page.goto('/journal')
      // The lock comes with the first full download of the sample data, slow on a busy iPhone run.
      await expect(page.getByTestId('journal-locked')).toBeVisible({ timeout: 20_000 })
      await scan(page, 'Locked Journal')
      await page.goto('/account')
      await expect(page.getByTestId('journal-passkeys')).toBeVisible()
      await scan(page, 'Journal lock card')
      await page.getByTestId('journal-change-passphrase').click()
      await expect(page.getByTestId('journal-lock-dialog').getByTestId('unlock-form')).toBeVisible()
      await scan(page, 'Journal lock window')
      // A long passkey name still fits a 320 px screen (SPEC §2 Long text).
      await page.getByTestId('journal-lock-dialog').getByTestId('close-x').click()
      await page.setViewportSize({ width: 320, height: 640 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('Help Topics window, also at 320 px (SPEC §5 Help)', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await page.goto('/help')
      await page.getByTestId('help-topics-button').click()
      await expect(page.getByTestId('help-topics-window')).toBeVisible()
      await scan(page, 'Help Topics window')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('Search window with results', async ({ page }) => {
      await page.goto('/tasks')
      // Wait for the page to be ready, or the click can land before Search is wired up.
      await expect(page.getByRole('heading', { name: msg.nav.home, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: /Search/ }).first().click()
      await expect(page.getByRole('searchbox')).toBeVisible()
      await page.getByRole('searchbox').fill('a')
      // The Filters panel, with More filters open (SPEC §5 Global search and tags, Filters).
      await page.getByTestId('search-filters').click()
      await page.getByTestId('search-more-filters').click()
      await scan(page, 'Search')
    })

    test('Tags panel open and grouped, with a long tag, also at 320 px (SPEC §2 Tags on every list)', async ({ page }) => {
      server.seed('item_tags', [{ id: 'it-bucket', item_type: 'vault_bucket', item_id: 'b-long', tag_id: 'tag-long' }])
      await page.setViewportSize({ width: 320, height: 800 })
      await page.goto('/vault')
      await page.getByTestId('tag-view').click()
      await page.getByTestId('tag-view-group').check()
      await expect(page.getByTestId('tag-view-chips')).toBeVisible()
      await scan(page, 'Tags panel')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('Dashboard arrange mode (SPEC §5 Dashboard, Widgets)', async ({ page }) => {
      await page.goto('/')
      await page.getByTestId('dash-arrange').click()
      await expect(page.getByTestId('arrange-dashboard').getByRole('switch').first()).toBeVisible()
      await scan(page, 'Arrange my Dashboard')
    })

    test('New habit, routine and event windows', async ({ page }) => {
      // Three pages and three scans: about 26 seconds alone on iPhone (WebKit), too close to the usual 30.
      test.slow()
      await page.goto('/habits')
      await expect(page.getByRole('heading', { name: msg.nav.habits, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: msg.habits.add }).click()
      await scan(page, 'New habit')
      await page.goto('/routines')
      await expect(page.getByRole('heading', { name: msg.nav.routines, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: /New routine/ }).click()
      await scan(page, 'New routine')
      await page.goto('/calendar')
      await expect(page.getByRole('heading', { name: msg.nav.calendar, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: msg.calendar.newEvent }).click()
      await scan(page, 'New event')
      await openAttendees(page.getByRole('dialog', { name: msg.calendar.editor.newHeading }))
      await page.getByRole('dialog', { name: msg.calendar.editor.newHeading }).getByRole('button', { name: msg.invites.contacts }).click()
      await expect(page.getByRole('dialog', { name: msg.contacts.heading }).getByTestId('contact')).toHaveCount(1)
      await scan(page, 'Contacts window')
      await page.goto('/tasks')
      await expect(page.getByRole('heading', { name: msg.nav.home, level: 1 })).toBeVisible()
      await expect(page.getByTestId('alerts-bell').first()).toHaveAccessibleName(/Alerts, \d+ new/)
      await page.getByTestId('alerts-bell').first().click()
      await expect(page.getByRole('dialog', { name: msg.alerts.heading })).toBeVisible()
      await scan(page, 'Alerts window')
    })

    test('Calendar item window, date grid and More details (feedback round 4)', async ({ page }, info) => {
      await page.goto('/calendar?date=2026-11-10&event=e-long')
      const view = page.getByTestId('calendar-item')
      await expect(view).toBeVisible()
      await scan(page, 'Calendar item window')
      await view.getByRole('button', { name: msg.calendar.view.edit }).click()
      const editor = page.getByRole('dialog', { name: msg.calendar.editor.heading })
      await editor.getByTestId('event-schedule').locator('summary').click()
      if (!isPhone(info)) await editor.getByRole('combobox', { name: 'Starts Date' }).click()
      await scan(page, 'Event editor with Schedule and the date grid open')
    })

    test('Vault item editor and an Undo line', async ({ page }) => {
      await page.goto('/vault?bucket=b1')
      await page.getByRole('button', { name: 'Open Dune' }).click()
      await scan(page, 'Vault item editor')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Delete Dune' }).click()
      await expect(page.getByTestId('undo-line').getByRole('button', { name: msg.undo.undo })).toBeVisible()
      await scan(page, 'Undo line')
    })

    test('Post It being edited on the Dashboard', async ({ page }) => {
      await page.goto('/')
      await page.getByTestId('postit').getByRole('button', { name: msg.postIts.edit }).click()
      // Editing brings the whole note into view, toolbar included (nothing under the header or bottom tabs).
      const fullScreen = page.getByTestId('postit').getByRole('button', { name: msg.editor.fullScreen })
      await expect(fullScreen).toBeInViewport({ ratio: 1 })
      await expect
        .poll(() => fullScreen.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + 2)) }))
        .toBe(true)
      await scan(page, 'Post It editing')
    })

    test('Focus timer, full screen and minimized', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: msg.dashboard.heading, level: 1 })).toBeVisible()
      await page.getByTestId('focus-open').locator('visible=true').click()
      await expect(page.getByRole('dialog', { name: msg.focus.menu })).toBeVisible()
      await expect(page.getByTestId('focus-pause')).toBeVisible()
      await scan(page, 'Focus timer')
      await page.getByRole('button', { name: msg.focus.minimize }).click()
      await expect(page.getByTestId('focus-pill')).toBeVisible()
      await scan(page, 'Focus timer pill')
    })

    test('Breathe', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: msg.dashboard.heading, level: 1 })).toBeVisible()
      await page.getByTestId('breathe-open').locator('visible=true').click()
      await expect(page.getByRole('dialog', { name: msg.breathe.heading })).toBeVisible()
      await scan(page, 'Breathe')
    })

    test('Journal full screen writing', async ({ page }) => {
      await page.goto('/journal')
      await page.getByRole('toolbar', { name: 'Formatting: How the day went' }).getByRole('button', { name: msg.editor.fullScreen }).click()
      await scan(page, 'Full screen writing')
    })

    test('Home page (signed out)', async ({ browser, baseURL }) => {
      const context = await browser.newContext({ colorScheme: scheme, baseURL })
      const page = await context.newPage()
      await page.goto('/')
      await expect(page.getByTestId('home-create').first()).toBeVisible()
      await scan(page, 'Home page')
      await context.close()
    })

    test('Assistant consent page, with a long assistant name, also at 320 px (SPEC §10)', async ({ page }) => {
      await page.route('**/auth/v1/oauth/authorizations/a-long', (route) =>
        route.fulfill({ json: { authorization_id: 'a-long', redirect_uri: 'https://a-really-long-assistant-site-name-that-someone-registered.example.com/callback', scope: 'email', client: { id: 'c-new', name: LONG_WORD, uri: '', logo_uri: '' }, user: { id: 'u', email: 'e' } } }),
      )
      server.rpcResults.has_assistant_grant = false
      await page.goto('/oauth/consent?authorization_id=a-long')
      await expect(page.getByTestId('consent-allow')).toBeVisible()
      await scan(page, 'Assistant consent')
      await page.setViewportSize({ width: 320, height: 700 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    })

    test('Guest answer page', async ({ page }) => {
      server.rpcResults.guest_invite = [
        { host_name: 'Alice Able', guest_name: 'Carol', title: 'Birthday party', notes: 'Bring games', start_date: '2026-11-20', start_time: '19:00:00', end_date: '2026-11-20', end_time: '22:00:00', repeat: 'never', timezone: 'America/New_York', response: 'pending', cancelled: false },
      ]
      await page.goto('/rsvp/inv-carol/tok-carol')
      await expect(page.getByRole('heading', { name: 'Birthday party' })).toBeVisible()
      await scan(page, 'Guest page')
    })
  })
}

test.describe('Spec §2 WCAG 2.2 AA: by hand checks made automatic', () => {
  test.beforeEach(async ({ page }) => {
    server = new FakeSupabase()
    await server.install(page)
    seedData()
    await page.clock.install({ time: NOW })
  })

  test('every page reflows at 320 px wide with no sideways scrolling (1.4.10)', async ({ page }) => {
    // Visits every page and waits for each to settle, so it gets more than the usual 30 seconds.
    test.slow()
    await page.setViewportSize({ width: 320, height: 640 })
    for (const [name, path, ready] of PAGES) {
      await page.goto(path)
      await ready(page)
      // Wait for every list to fill in from the device's data before measuring.
      await page.waitForLoadState('networkidle')
      // No single signal says every list has drawn; too short a wait can only miss an overflow, never invent one.
      // eslint-disable-next-line no-restricted-syntax -- no result to wait for
      await page.waitForTimeout(300)
      const { overflow, culprits } = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth
        const culprits = [...document.querySelectorAll('main *')]
          .filter((el) => el.getBoundingClientRect().right > vw + 1)
          .slice(-4)
          .map((el) => `<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 80)}"> ${(el.textContent ?? '').slice(0, 40)}`)
        return { overflow: document.documentElement.scrollWidth - vw, culprits }
      })
      expect(overflow, `${name} scrolls sideways because of: ${culprits.join(' | ')}`).toBeLessThanOrEqual(0)
    }
  })

  test('SPEC §5 Comments: the comments window passes axe and fits long text at 320 px, with its writing box in view', async ({ page }) => {
    const [ME, FRIEND_ID] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
    server.seed('vault_shares', [{ id: 's-c', bucket_id: 'b1', member: FRIEND_ID }])
    server.seed('vault_items', [{ id: 'v-talk', bucket_id: 'b1', title: LONG_LINE, notes: PARAGRAPH, checked: false }])
    server.seed('vault_comments', [
      ...Array.from({ length: 8 }, (_, i) => ({ id: `c-${i}`, user_id: FRIEND_ID, item_id: 'v-talk', bucket_id: 'b1', parent_id: null, body: i ? PARAGRAPH : LONG_WORD, author_name: LONG_LINE })),
      { id: 'c-reply', user_id: ME, item_id: 'v-talk', bucket_id: 'b1', parent_id: 'c-0', body: LONG_WORD },
    ])
    server.seed('vault_comment_likes', [{ id: 'l-c', user_id: FRIEND_ID, comment_id: 'c-reply', bucket_id: 'b1', liker_name: LONG_WORD }])
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/vault?bucket=b1&item=v-talk&comment=c-0')
    const talk = page.getByTestId('vault-comments')
    await expect(talk.getByTestId('vault-comment')).toHaveCount(9)
    await expect(talk.getByRole('textbox')).toBeInViewport({ ratio: 1 })
    const wide = await talk.evaluate((d) => [d, ...d.querySelectorAll('*')].filter((el) => !el.classList.contains('sr-only') && el.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).length)
    expect(wide).toBe(0)
    expect(await talk.getByTestId('comments-scroll').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="vault-comments"]').withTags(WCAG_AA).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    // The same conversation inside the item's edit window.
    await page.goto('/vault?bucket=b1&item=v-talk')
    const fold = page.getByTestId('vault-item-talk')
    await fold.getByTestId('fold-header').click()
    await expect(fold.getByTestId('vault-comment')).toHaveCount(9)
    await expect(fold.getByRole('textbox')).toBeInViewport({ ratio: 1 })
    expect(await fold.evaluate((d) => [...d.querySelectorAll('*')].filter((el) => !el.classList.contains('sr-only') && el.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).length)).toBe(0)
    expect((await new AxeBuilder({ page }).include('[data-testid="vault-item-talk"]').withTags(WCAG_AA).analyze()).violations).toEqual([])
  })

  test('each page has its own title (2.4.2)', async ({ page }) => {
    await page.goto('/journal')
    await expect(page).toHaveTitle('Journal · My Brain')
    await page.goto('/vault')
    await expect(page).toHaveTitle('The Vault · My Brain')
  })

  test('a Skip to content link is the first thing the keyboard reaches, and jumps past the menu (2.4.1)', async ({ page }, info) => {
    test.skip(isSafari(info), 'Safari only Tabs to links with Option+Tab, a Safari setting')
    await page.goto('/journal')
    await expect(page.getByRole('heading', { name: msg.nav.journal, level: 1 })).toBeVisible()
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: msg.skipToContent })
    await expectFocused(skip)
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expectFocused(page.getByRole('heading', { name: msg.nav.journal, level: 1 }))
  })

  test('focused controls show a visible focus ring (2.4.7)', async ({ page }) => {
    await page.goto('/vault?bucket=b1')
    await expect(page.getByText('Dune')).toBeVisible()
    const box = page.getByRole('textbox', { name: 'Add to Books' })
    await box.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    const outline = await box.evaluate((el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth)
    expect(outline).toBe('solid 3px')
  })

  test('routine steps can be sorted by tapping instead of dragging (2.5.7)', async ({ page }) => {
    await page.goto('/routines')
    await page.locator('[data-testid^="routine-"]').first().getByRole('heading').click()
    const dialog = page.getByRole('dialog')
    const steps = dialog.getByTestId('routine-step-row').locator('input')
    await expect(steps.first()).toHaveValue('Brush teeth')
    await dialog.getByRole('button', { name: /^Reorder Brush teeth/ }).click()
    await dialog.getByRole('group', { name: 'Move Brush teeth' }).getByRole('button', { name: /Move down/ }).click()
    await expect(steps.nth(1)).toHaveValue('Brush teeth')
  })


  test('the page name is announced after moving to another page (4.1.3)', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: msg.dashboard.heading, level: 1 })).toBeVisible()
    await page.goto('/journal')
    await expect(page.getByRole('heading', { name: msg.nav.journal, level: 1 })).toBeVisible()
    await goTo(page, 'Habits')
    await expect(page.getByTestId('page-announcement')).toHaveText(msg.nav.habits)
  })
})

test.describe('Spec §2 Windows keep focus inside while open and give it back when they close', () => {
  test.beforeEach(async ({ page }) => {
    server = new FakeSupabase()
    await server.install(page)
    seedData()
    await page.clock.install({ time: NOW })
  })

  async function tabsStayInside(page: Page, modal: ReturnType<Page['getByRole']>, presses = 25) {
    for (let i = 0; i < presses; i++) {
      await page.keyboard.press('Tab')
      expect(await modal.evaluate((el) => el.contains(document.activeElement)), `Tab ${i + 1} left the window`).toBe(true)
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Shift+Tab')
      expect(await modal.evaluate((el) => el.contains(document.activeElement)), `Shift+Tab ${i + 1} left the window`).toBe(true)
    }
  }

  test('the Capture window traps Tab, and Escape returns focus to the Capture button', async ({ page }) => {
    await page.goto('/habits')
    await expect(page.getByRole('heading', { name: msg.nav.habits, level: 1 })).toBeVisible()
    const open = page.getByRole('button', { name: '+ Capture' })
    await open.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: msg.capture.openButton })
    await expect(dialog).toBeVisible()
    await tabsStayInside(page, dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expectFocused(open)
  })

  test('a confirmation over an editor traps Tab; closing each returns focus to what opened it', async ({ page }) => {
    // Deleting a habit still asks first (it removes its history, SPEC §2).
    await page.goto('/habits')
    const openItem = page.getByRole('button', { name: /^Take meds/ }).first()
    await openItem.focus()
    await page.keyboard.press('Enter')
    const editor = page.getByRole('dialog', { name: msg.habits.editor.heading })
    await expect(editor).toBeVisible()
    const del = editor.getByRole('button', { name: /Delete/ })
    await del.focus()
    await page.keyboard.press('Enter')
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await tabsStayInside(page, confirm, 6)
    await confirm.getByRole('button', { name: /Keep/ }).click()
    await expectFocused(del)
    await page.keyboard.press('Escape')
    await expect(editor).toBeHidden()
    await expectFocused(openItem)
  })

  test('the Search window traps Tab and gives focus back when closed', async ({ page }) => {
    await page.goto('/tasks')
    await expect(page.getByText('pay rent')).toBeVisible()
    const open = page.getByRole('button', { name: /Search/ }).first()
    await expect(open).toBeVisible()
    await open.focus()
    await expectFocused(open)
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('searchbox') })
    await expect(dialog).toBeVisible()
    await page.getByRole('searchbox').fill('a')
    await tabsStayInside(page, dialog)
    // Escape from the box itself, with text in it: the browser's own Escape (clear the box) mustn't keep the window open.
    await page.getByRole('searchbox').focus()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expectFocused(open)
  })

  test('SPEC §2 Undo in place: deleted from its editor window by keyboard, focus lands on the Undo where the row was', async ({ page }) => {
    server.seed('quests', [{ id: 'q-del', title: 'Build a shed', status: 'open', times_picked: 0 }])
    await page.goto('/quests')
    const row = page.getByRole('button', { name: /^Build a shed/ }).first()
    await row.focus()
    await page.keyboard.press('Enter')
    const editor = page.getByRole('dialog')
    await editor.getByRole('button', { name: msg.quests.editor.delete }).focus()
    await page.keyboard.press('Enter')
    await expect(editor).toBeHidden()
    await expectFocused(page.getByTestId('undo-button'))
  })

  test('full screen writing traps Tab', async ({ page }) => {
    await page.goto('/journal')
    await page.getByRole('toolbar', { name: 'Formatting: How the day went' }).getByRole('button', { name: msg.editor.fullScreen }).click()
    const dialog = page.getByRole('dialog', { name: msg.journal.writeLabel })
    await expect(dialog).toBeVisible()
    await tabsStayInside(page, dialog, 15)
  })

  test('full screen writing opened from a window is a window on top: Escape leaves full screen and keeps the first one open', async ({ page }) => {
    await page.goto('/habits')
    await page.getByRole('button', { name: '+ Capture' }).click()
    const capture = page.getByRole('dialog', { name: msg.capture.windowLabel })
    await capture.getByRole('group', { name: msg.capture.whereHeading }).getByRole('button', { name: 'Post It', exact: true }).click()
    const toggle = capture.getByRole('toolbar', { name: `${msg.editor.toolbar}: ${msg.postIts.label}` }).getByRole('button', { name: msg.editor.fullScreen })
    const writing = capture.getByRole('textbox', { name: msg.postIts.label })
    await writing.click()
    await expectFocused(writing)
    await toggle.click()
    const full = page.getByRole('dialog', { name: msg.postIts.label })
    await expect(full).toBeVisible()
    const fullWriting = full.getByRole('textbox', { name: msg.postIts.label })
    await expectFocused(fullWriting)
    await tabsStayInside(page, full, 12)
    // Escape straight after typing, so the writing has focus: the editor must not swallow it.
    await fullWriting.click()
    await expectFocused(fullWriting)
    await page.keyboard.type('Milk')
    await page.keyboard.press('Escape')
    await expect(full).toBeHidden()
    await expect(capture).toBeVisible()
    await expect(writing).toHaveText('Milk')
    // Focus goes back to what had it before full screen: the writing.
    await expectFocused(writing)
  })

  test('on a phone the More panel traps Tab, and Escape closes it and returns focus to More', async ({ page }, info) => {
    test.skip(!isPhone(info) || isSafari(info), 'the More panel is a window only on a phone; Safari Tabs to links only with Option+Tab')
    await page.goto('/tasks')
    await expect(page.getByRole('heading', { name: msg.nav.home, level: 1 })).toBeVisible()
    const more = page.getByTestId('bottom-tabs').getByRole('button', { name: /^More/ })
    await more.click()
    const sheet = page.getByRole('dialog', { name: msg.nav.more })
    await expect(sheet).toBeVisible()
    await tabsStayInside(page, sheet)
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expectFocused(more)
  })
})

test.describe('Spec §5 Time fields: type or pick (computer); the device picker on a phone', () => {
  test.beforeEach(async ({ page }) => {
    server = new FakeSupabase()
    await server.install(page)
    await page.clock.install({ time: NOW })
  })

  test('on a phone the device time picker is used', async ({ page }, info) => {
    test.skip(!isPhone(info), 'phone only')
    await page.goto('/habits')
    await page.getByRole('button', { name: msg.habits.add }).click()
    await page.getByTestId('habit-reminders').locator('summary').click()
    await expect(page.getByLabel(msg.habits.editor.notifyTime)).toHaveAttribute('type', 'time')
  })

  test.describe('on a computer', () => {
    test.beforeEach(({}, info) => {
      test.skip(isPhone(info), 'computer only')
    })
    const openEditor = async (page: Page) => {
      await page.goto('/habits')
      await page.getByRole('button', { name: msg.habits.add }).click()
      const dialog = page.getByRole('dialog', { name: msg.habits.editor.newHeading })
      await dialog.getByLabel(msg.capture.titleLabel).fill('Stretch')
      await dialog.getByTestId('habit-reminders').locator('summary').click()
      return dialog
    }

    test('typing "830p" saves 20:30 and shows "8:30 pm"', async ({ page }) => {
      const dialog = await openEditor(page)
      const box = dialog.getByRole('combobox', { name: msg.habits.editor.notifyTime })
      await box.fill('830p')
      await box.press('Tab')
      await expect(box).toHaveValue('8:30 pm')
      await dialog.getByRole('button', { name: msg.capture.save }).click()
      await expect.poll(() => server.written('habits').at(-1)).toMatchObject({ title: 'Stretch', notify_time: '20:30' })
    })

    test('clicking opens a list every 15 minutes; a time is picked with the mouse', async ({ page }) => {
      const dialog = await openEditor(page)
      const box = dialog.getByRole('combobox', { name: msg.habits.editor.notifyTime })
      await box.click()
      await expect(box).toHaveAttribute('aria-expanded', 'true')
      const list = dialog.getByRole('listbox', { name: msg.timeInput.listLabel })
      await expect(list.getByRole('option')).toHaveCount(96)
      await list.getByRole('option', { name: '7:15 am' }).click()
      await expect(box).toHaveValue('7:15 am')
      await expect(list).toBeHidden()
      await dialog.getByRole('button', { name: msg.capture.save }).click()
      await expect.poll(() => server.written('habits').at(-1)).toMatchObject({ notify_time: '07:15' })
    })

    test('the keyboard works: Down opens and moves, Enter picks, Escape closes only the list', async ({ page }) => {
      const dialog = await openEditor(page)
      const box = dialog.getByRole('combobox', { name: msg.habits.editor.notifyTime })
      await box.focus()
      await page.keyboard.press('ArrowDown')
      await expect(box).toHaveAttribute('aria-activedescendant', /opt-0800$/)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect(box).toHaveValue('8:30 am')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Escape')
      await expect(box).toHaveAttribute('aria-expanded', 'false')
      await expect(dialog).toBeVisible()
    })

    test('something that is not a time goes back to the saved time; clearing it leaves no time', async ({ page }) => {
      const dialog = await openEditor(page)
      const box = dialog.getByRole('combobox', { name: msg.habits.editor.notifyTime })
      await box.fill('9am')
      await box.press('Tab')
      await box.fill('banana')
      await box.press('Tab')
      await expect(box).toHaveValue('9:00 am')
      await box.fill('')
      await box.press('Tab')
      await dialog.getByRole('button', { name: msg.capture.save }).click()
      await expect.poll(() => server.written('habits').at(-1)).toMatchObject({ notify_time: null })
    })

    test('the open list passes the accessibility checks', async ({ page }) => {
      const dialog = await openEditor(page)
      await dialog.getByRole('combobox', { name: msg.habits.editor.notifyTime }).click()
      await scan(page, 'Time list open')
    })
  })
})
