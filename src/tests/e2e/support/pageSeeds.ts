import type { FakeSupabase } from './fakeSupabase'
import { questRow } from '../../support/rows'
import { LONG_LINE, LONG_WORD, PARAGRAPH } from './longText'
import { RID } from './pages'

function seedLong(server: FakeSupabase) {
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

/** Something on every page, ordinary and long, so a check of the whole app sees each page full (Tue Nov 10 2026). */
export function seedData(server: FakeSupabase) {
  seedLong(server)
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
