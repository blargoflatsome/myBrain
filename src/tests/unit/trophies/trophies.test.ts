// SPEC §5 Trophies: what history earns, levels, and comebacks.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBrainStore } from '@/stores/brain'
import { FakeRemote } from '@/tests/support/fakeRemote'
import { journalComeback, myVault, newLevels, shownLevel, taskComeback, trophyStates, trophyValues, type TrophyHistory } from '@/trophies/rules'
import { levelFor, TIERS, TROPHIES, trophyRowId } from '@/trophies/definitions'
import { badgeId, BADGES } from '@/celebrate/rules'
import type { ActivityKind, EventRow, HabitRow, JournalEntryRow, LifetimeTallyRow, RoutineRow, TaskRow } from '@/sync/types'
import { addDays, localMoment } from '@/time/days'

const TZ = 'America/New_York'
const U = '11111111-1111-4111-8111-111111111111'
const NOW = new Date('2026-11-10T17:00:00Z') // Tue Nov 10, noon in New York
const empty = (): TrophyHistory => ({
  tasks: [], habits: [], habitLogs: [], routines: [], routineRuns: [], journalEntries: [], quests: [], questLogs: [], vaultItems: [],
  vaultBuckets: [], events: [], invites: [], activity: [], userId: U, accountCreated: null, connections: null, blocks: null, cheers: null, tally: null,
})
const habit = (id: string, extra: Partial<HabitRow> = {}): HabitRow => ({ id, title: id, notify_time: null, timer_minutes: null, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-10-01', deleted_at: null, ...extra })
const done = (habitId: string, date: string) => ({ id: `${habitId}-${date}`, habit_id: habitId, date, status: 'completed' as const, completed_at: `${date}T15:00:00Z`, deleted_at: null })
const task = (id: string, extra: Partial<TaskRow> = {}): TaskRow => ({ id, title: id, due_date: '2026-11-10', status: 'open', source: 'manual', deleted_at: null, ...extra })
const entry = (date: string, extra: Partial<JournalEntryRow> = {}): JournalEntryRow => ({ id: date, date, body: '<p>words here</p>', deleted_at: null, ...extra }) as JournalEntryRow
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))
const values = (h: Partial<TrophyHistory>) => trophyValues({ ...empty(), ...h }, NOW, TZ)

describe('SPEC §5 Trophies: tiers and levels', () => {
  it('has six tiers, Bronze to Legendary, and a level is how many thresholds are reached', () => {
    expect(TIERS).toEqual(['bronze', 'silver', 'gold', 'platinum', 'diamond', 'legendary'])
    const streak = TROPHIES.find((t) => t.id === 'habit_streak')!
    expect(streak.levels).toEqual([3, 7, 30, 60, 182, 365])
    expect([2, 3, 7, 29, 365].map((v) => levelFor(streak, v))).toEqual([0, 1, 2, 2, 6])
  })
  it('trophy row ids are the same on every device and never collide with first-time badges', () => {
    const ids = [...TROPHIES.map((t) => trophyRowId(U, t.id)), ...BADGES.map((b) => badgeId(U, b))]
    expect(new Set(ids).size).toBe(ids.length)
    expect(trophyRowId(U, 'habit_streak')).toBe(trophyRowId(U, 'habit_streak'))
  })
  it('a level is never taken away: the shown level is the saved one when history says less', () => {
    const [state] = trophyStates({ habit_streak: 2 }, [{ id: 'x', kind: 'habit_streak', earned_at: '2026-11-01T00:00:00Z', levels: ['a', 'b'], deleted_at: null }])
    expect(shownLevel(state!)).toBe(2)
    expect(newLevels([state!])).toEqual([])
  })
})

describe('SPEC §5 Trophies: streaks', () => {
  it('habit streak is my best run on any habit; missing a day afterwards keeps it', () => {
    const logs = days('2026-10-01', 8).map((d) => done('h1', d))
    expect(values({ habits: [habit('h1')], habitLogs: logs }).habit_streak).toBe(8)
  })
  it('a habit that is not daily counts its scheduled days (7 Thursdays in a row is a week)', () => {
    const thursdays = days('2026-09-24', 7).map((_, i) => addDays('2026-09-24', i * 7))
    const h = habit('thu', { weekdays: [4], start_date: '2026-09-24' })
    expect(values({ habits: [h], habitLogs: thursdays.map((d) => done('thu', d)) }).habit_streak).toBe(7)
  })
  it('journal streak counts entries I wrote, not ones the app wrote', () => {
    const entries = [...days('2026-11-01', 3).map((d) => entry(d)), entry('2026-11-04', { auto: true }), entry('2026-11-05')]
    expect(values({ journalEntries: entries }).journal_streak).toBe(3)
  })
  it('good days: my best run of Yes answers', () => {
    const entries = [...days('2026-11-01', 4).map((d) => entry(d, { better_than_yesterday: true })), entry('2026-11-05', { better_than_yesterday: false })]
    expect(values({ journalEntries: entries }).good_days).toBe(4)
  })
  it('perfect-day streak skips days with no habit scheduled', () => {
    const h = habit('mwf', { weekdays: [1, 3, 5], start_date: '2026-11-02' })
    expect(values({ habits: [h], habitLogs: ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09'].map((d) => done('mwf', d)) }).perfect_streak).toBe(4)
  })
})

describe('SPEC §5 Trophies: totals', () => {
  it('counts tasks created and completed, habit check-ins and quests finished', () => {
    const v = values({
      tasks: [task('a', { status: 'done', completed_at: '2026-11-09T15:00:00Z' }), task('b'), task('c', { deleted_at: '2026-11-01T00:00:00Z' })],
      habits: [habit('h1')],
      habitLogs: [done('h1', '2026-11-01'), done('h1', '2026-11-02')],
      questLogs: [{ id: 'q', quest_id: 'q1', date: '2026-11-01', completed_at: '2026-11-01T12:00:00Z', deleted_at: null }],
    })
    expect(v).toMatchObject({ tasks_created: 3, tasks_completed: 1, habits_created: 1, habit_checkins: 2, quests_finished: 1 })
  })
})

describe('SPEC §7: deleted tasks stay on the device because trophies count them', () => {
  it('a task I deleted still counts toward Tasks created when trophies are worked out from this device', async () => {
    setActivePinia(createPinia())
    const brain = useBrainStore()
    brain.online = false
    brain.start(`u-${crypto.randomUUID()}`, new FakeRemote())
    try {
      await brain.db!.tasks.bulkPut([task('kept'), task('gone', { deleted_at: '2026-11-01T00:00:00Z' })])
      const history = await brain.trophyHistory({ accountCreated: null, connections: null, blocks: null, cheers: null })
      expect(trophyValues(history, NOW, TZ).tasks_created).toBe(2)
    } finally {
      const db = brain.db
      brain.stop()
      await db?.delete()
    }
  })
})

describe('SPEC §4 Keeping the database small: trophies stay right', () => {
  // Deleted in June, finished in 2025: the server removes these and counts them in the tally (cutoffs in September and
  // November 2025). Before, while both are here, and after: the same values.
  const gone = '2026-06-01T00:00:00Z'
  const routine = (id: string, extra: Partial<RoutineRow> = {}): RoutineRow => ({ id, title: id, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-05-01', deleted_at: null, ...extra })
  const event = (id: string, extra: Partial<EventRow> = {}) => ({ id, user_id: U, title: id, start_date: '2026-03-10', start_time: null, end_date: '2026-03-10', end_time: null, repeat: 'never', reminder_minutes: null, deleted_at: null, ...extra }) as EventRow
  const removed: Partial<TrophyHistory> = {
    tasks: [task('deleted', { deleted_at: gone }), task('done', { status: 'done', completed_at: '2025-06-01T12:00:00Z' })],
    habits: [habit('walk', { deleted_at: gone, best_streak: 4 })],
    habitLogs: [done('walk', '2026-05-01'), done('walk', '2026-05-02')],
    routines: [routine('morning', { deleted_at: gone, best_streak: 3 })],
    routineRuns: [{ id: 'run', routine_id: 'morning', date: '2026-05-01', started_at: '2026-05-01T12:00:00Z', finished_at: '2026-05-01T12:10:00Z', deleted_at: null }],
    quests: [{ id: 'hike', title: 'Hike', energy_level: 'fun', status: 'open', deleted_at: gone }],
    questLogs: [{ id: 'hiked', quest_id: 'hike', date: '2026-05-01', completed_at: '2026-05-01T12:00:00Z', deleted_at: null }],
    vaultBuckets: [{ id: 'films', name: 'Films', position: 0, deleted_at: gone } as never],
    vaultItems: [{ id: 'film', bucket_id: 'films', title: 'Film', deleted_at: gone } as never],
    events: [event('cancelled', { cancelled_at: gone, deleted_at: gone })],
  }
  const kept: Partial<TrophyHistory> = { tasks: [task('open')], events: ['a', 'b', 'c', 'd'].map((id) => event(id)) }
  const tally: LifetimeTallyRow = {
    id: 'tally', tasks_created: 2, tasks_completed: 1, habits_created: 1, habit_checkins: 2, routines_finished: 1, quests_finished: 1,
    quest_energies: ['fun'], vault_items: 1, vault_buckets: 1, adulting_cancelled_months: ['2026-03'], best_habit_streak: 4, best_routine_streak: 3,
    deleted_before: '2026-09-01T00:00:00Z', finished_before: '2025-11-10T00:00:00Z', deleted_at: null,
  }
  const counted = ['tasks_created', 'tasks_completed', 'habits_created', 'habit_checkins', 'habit_streak', 'routines_finished', 'routine_streak', 'quests_finished', 'every_energy', 'vault_items', 'organized', 'adulting']
  const pick = (v: Record<string, number>) => Object.fromEntries(counted.map((k) => [k, v[k]]))
  const merged = (a: Partial<TrophyHistory>, b: Partial<TrophyHistory>) =>
    Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, [...((a as Record<string, unknown[]>)[k] ?? []), ...((b as Record<string, unknown[]>)[k] ?? [])]])) as Partial<TrophyHistory>

  it('removed rows keep counting through the tally, and a row both here and before the cutoffs counts once', () => {
    const before = pick(values(merged(kept, removed)))
    expect(before).toMatchObject({ tasks_created: 3, tasks_completed: 1, habit_streak: 4, routine_streak: 3, every_energy: 1, adulting: 0 })
    expect(pick(values({ ...merged(kept, removed), tally }))).toEqual(before)
    expect(pick(values({ ...kept, tally }))).toEqual(before)
  })

  it("an item I added to someone else's bucket counts once after the server removes that bucket", () => {
    const bucket = { id: 'theirs', user_id: 'bob', name: 'Films', position: 0, deleted_at: gone } as never
    const item = { id: 'mine', bucket_id: 'theirs', title: 'Film', added_by: U, deleted_at: null } as never
    expect(myVault([item], [bucket], null, U).vaultItems).toHaveLength(1)
    expect(myVault([item], [bucket], tally, U)).toEqual({ vaultItems: [], vaultBuckets: [] })
  })

  it('a deleted habit or routine keeps counting for its best streak, and nothing else from its days', () => {
    const v = values({ habits: [habit('walk', { deleted_at: gone, best_streak: 4 })], routines: [routine('morning', { deleted_at: gone, best_streak: 3 })] })
    expect(v).toMatchObject({ habit_streak: 4, routine_streak: 3, perfect_streak: 0 })
  })

  it('deleting a habit or routine in the app records the best streak the trophy rules work out', async () => {
    setActivePinia(createPinia())
    const brain = useBrainStore()
    brain.online = false
    brain.start(`u-${crypto.randomUUID()}`, new FakeRemote())
    try {
      await brain.db!.habits.put(habit('walk', { start_date: '2026-11-01', best_streak: 0 }))
      await brain.db!.habit_logs.bulkPut(days('2026-11-02', 3).map((d) => done('walk', d)))
      await brain.db!.routines.put(routine('morning', { start_date: '2026-11-07' }))
      await brain.db!.routine_runs.bulkPut(days('2026-11-07', 2).map((d) => ({ id: d, routine_id: 'morning', date: d, started_at: `${d}T12:00:00Z`, finished_at: `${d}T12:10:00Z`, deleted_at: null })))
      await brain.deleteHabit('walk', NOW, TZ)
      await brain.deleteRoutine('morning', NOW, TZ)
      expect(await brain.db!.habits.get('walk')).toMatchObject({ best_streak: 3, deleted_at: NOW.toISOString() })
      expect(await brain.db!.routines.get('morning')).toMatchObject({ best_streak: 2, deleted_at: NOW.toISOString() })
    } finally {
      const db = brain.db
      brain.stop()
      await db?.delete()
    }
  })
})

describe('SPEC §5 Trophies: brain dumps and focus (from the activity log)', () => {
  const act = (kind: ActivityKind, at: string, detail = {}) => ({ id: `${kind}${at}`, kind, at, detail, deleted_at: null })
  it('most captures in one day, Capture types tried, and times the Orphans list was emptied', () => {
    const v = values({
      activity: [
        ...['task', 'vault', 'quest', 'habit', 'postit', 'later'].map((type, i) => act('capture', `2026-11-09T1${i}:00:00Z`, { type })),
        act('capture', '2026-11-08T15:00:00Z', { type: 'task' }),
        act('orphans_cleared', '2026-11-09T12:00:00Z'),
      ],
    })
    expect(v).toMatchObject({ brain_dump: 6, tried_everything: 6, orphan_wrangler: 1 })
  })
  it('a full cycle is 4 sessions in one day; hours add up the minutes', () => {
    const v = values({ activity: [0, 1, 2, 3].map((i) => act('focus', `2026-11-09T1${i}:00:00Z`, { minutes: 25 })) })
    expect(v).toMatchObject({ full_cycle: 4, focus_days: 1, focus_hours: 1 })
  })
  it('Focused together counts different days with a session someone else was in the focus room for', () => {
    const v = values({
      activity: [
        act('focus', '2026-11-08T15:00:00Z', { minutes: 25, together: true }),
        act('focus', '2026-11-08T18:00:00Z', { minutes: 25, together: true }),
        act('focus', '2026-11-09T15:00:00Z', { minutes: 25 }),
      ],
    })
    expect(v.focused_together).toBe(1)
  })
  it('Breathing days count different days with a finished Breathe', () => {
    const v = values({ activity: ['2026-11-08T15:00:00Z', '2026-11-08T18:00:00Z', '2026-11-09T15:00:00Z'].map((at) => act('breathe', at)) })
    expect(v.breathing_days).toBe(2)
  })
})

describe('SPEC §5 Trophies: Cheering others on', () => {
  it("comes from my tally on the server, and waits (nothing earned) while it can't be asked", () => {
    const v = values({ cheers: { given: 12, days: 5, firsts: 5, unstuck: 1, whileStuck: true } })
    expect(v).toMatchObject({ cheers_given: 12, cheer_days: 5, cheer_firsts: 5, cheer_unstuck: 1, cheering_while_stuck: 1 })
    const levels = trophyStates(v, []).filter((s) => s.trophy.category === 'cheering' || s.trophy.id === 'cheering_while_stuck').map((s) => [s.trophy.id, s.level])
    expect(Object.fromEntries(levels)).toEqual({ cheers_given: 1, cheer_days: 1, cheer_firsts: 1, cheer_unstuck: 1, cheering_while_stuck: 1 })
    expect(values({}).cheers_given).toBe(0)
  })
})

describe('SPEC §5 Trophies: perfect weeks and taking care of myself', () => {
  it('a perfect week runs Sunday to Saturday', () => {
    const logs = days('2026-11-01', 7).map((d) => done('h1', d)) // Sun Nov 1 to Sat Nov 7
    expect(values({ habits: [habit('h1', { start_date: '2026-11-01' })], habitLogs: logs }).perfect_week).toBe(1)
    expect(values({ habits: [habit('h1', { start_date: '2026-11-01' })], habitLogs: logs.slice(1) }).perfect_week).toBe(0)
  })
  it('a priority habit done on its days counts, in a row', () => {
    const logs = days('2026-11-01', 7).map((d) => done('h1', d))
    expect(values({ habits: [habit('h1', { start_date: '2026-11-01', is_priority: true })], habitLogs: logs }).on_it).toBe(7)
    expect(values({ habits: [habit('h1', { start_date: '2026-11-01' })], habitLogs: logs }).on_it).toBe(0)
  })
})

describe('SPEC §5 Trophies: time of day and surprises', () => {
  it('early bird is 4 to 7 am, so a 2 am task never earns it', () => {
    expect(values({ tasks: [task('a', { status: 'done', completed_at: '2026-11-09T11:30:00Z' })] }).early_bird).toBe(1) // 6:30 am
    expect(values({ tasks: [task('a', { status: 'done', completed_at: '2026-11-09T07:00:00Z' })] }).early_bird).toBe(0) // 2 am
  })
  it('weekend warrior: tasks done on the Saturday and Sunday of one weekend', () => {
    const v = values({ tasks: [task('a', { status: 'done', completed_at: '2026-11-07T15:00:00Z' }), task('b', { status: 'done', completed_at: '2026-11-08T15:00:00Z' })] })
    expect(v.weekend_warrior).toBe(1)
  })
  it('Monday, handled: every task due that Monday done', () => {
    expect(values({ tasks: [task('a', { due_date: '2026-11-09', status: 'done', completed_at: '2026-11-09T15:00:00Z' })] }).monday_handled).toBe(1)
    expect(values({ tasks: [task('a', { due_date: '2026-11-09', status: 'done', completed_at: '2026-11-09T15:00:00Z' }), task('b', { due_date: '2026-11-09' })] }).monday_handled).toBe(0)
  })
  it('that was fast (within a minute) and just in time (11:50 to 11:59 pm on its due day)', () => {
    const v = values({
      tasks: [
        task('a', { status: 'done', created_at: '2026-11-09T15:00:00Z', completed_at: '2026-11-09T15:00:40Z' }),
        task('b', { due_date: '2026-11-09', status: 'done', completed_at: '2026-11-10T04:55:00Z' }), // 11:55 pm Nov 9
      ],
    })
    expect(v).toMatchObject({ that_was_fast: 1, just_in_time: 1 })
  })
  it('people and boundaries come from the server, and wait when offline', () => {
    expect(values({ connections: 5, blocks: 1 })).toMatchObject({ making_friends: 5, boundaries: 1 })
    expect(values({})).toMatchObject({ making_friends: 0, boundaries: 0 })
  })
  it('anniversaries count days since my account was made', () => {
    expect(values({ accountCreated: '2026-10-10T12:00:00Z' }).anniversary).toBe(31)
  })
})

describe('SPEC §5 Trophies: events (Adulting)', () => {
  const ev = (id: string, date: string, extra = {}) => ({ id, user_id: U, title: id, start_date: date, start_time: null, end_date: date, end_time: null, repeat: 'never' as const, reminder_minutes: null, deleted_at: null, ...extra })
  it('4 events in a finished month with none cancelled', () => {
    const events = ['2026-10-02', '2026-10-09', '2026-10-16', '2026-10-23'].map((d, i) => ev(`e${i}`, d))
    expect(values({ events }).adulting).toBe(1)
    expect(values({ events: [...events, ev('x', '2026-10-30', { cancelled_at: '2026-10-29T00:00:00Z' })] }).adulting).toBe(0)
  })

  it("someone else's events I said Yes to count; once the host deletes one it doesn't, and dropping out still rules the month out", () => {
    const BOB = '22222222-2222-4222-8222-222222222222'
    const events = ['2026-10-02', '2026-10-09', '2026-10-16', '2026-10-23', '2026-10-30'].map((d, i) => ev(`e${i}`, d, { user_id: BOB }))
    const invite = (event: string, response: 'yes' | 'dropped') => ({ id: `i-${event}`, event_id: event, response, deleted_at: null }) as never
    const yes = events.slice(0, 4).map((e) => invite(e.id, 'yes'))
    expect(values({ events, invites: yes }).adulting).toBe(1)
    const deleted = [{ ...events[0]!, deleted_at: '2026-10-25T00:00:00Z' }, ...events.slice(1)]
    expect(values({ events: deleted, invites: yes }).adulting).toBe(0)
    const dropped = [...yes, invite('e4', 'dropped')]
    expect(values({ events: [...events.slice(0, 4), { ...events[4]!, deleted_at: '2026-10-31T00:00:00Z' }], invites: dropped }).adulting).toBe(0)
  })
})

describe('SPEC §5 Trophies: comebacks', () => {
  it('a journal entry after 2 or more days without one', () => {
    expect(journalComeback([entry('2026-11-06')], '2026-11-09')).toBe(true)
    expect(journalComeback([entry('2026-11-07')], '2026-11-09')).toBe(false)
  })
  it('finishing a task that carried over 3 or more days, or an Undated one older than 30 days', () => {
    expect(taskComeback(task('a', { due_date: '2026-11-07' }), '2026-11-10', TZ)).toBe('carried')
    expect(taskComeback(task('a', { due_date: '2026-11-08' }), '2026-11-10', TZ)).toBeNull()
    expect(taskComeback(task('a', { due_date: null, created_at: '2026-10-01T12:00:00Z' }), '2026-11-10', TZ)).toBe('old_undated')
  })
  it('reads moments in my time zone', () => {
    expect(localMoment('2026-11-10T04:55:00Z', TZ)).toEqual({ date: '2026-11-09', hour: 23, minute: 55 })
  })
})
