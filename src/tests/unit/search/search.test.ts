// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { newEvent } from '@/events/rules'
import { emptyFilters, filterCount, fold, groupResults, recentlyAdded, search, searchDocs, snippet, suggestFilters, takeHashTags, typingTag, withoutWords, type SearchFilters } from '@/search/search'
import { messages } from '@/messages'

const f = (more: Partial<SearchFilters>): SearchFilters => ({ ...emptyFilters(), ...more })

const UID = '11111111-2222-4333-8444-555555555555'

describe('Spec §5 Global search', () => {
  const docs = searchDocs({
    tasks: [{ id: 't1', title: 'Book café table', notes: 'for Sam', due_date: '2026-11-10', status: 'open', source: 'manual', updated_at: '2026-11-02', deleted_at: null }],
    vaultItems: [{ id: 'v1', bucket_id: 'b1', title: 'Luigi’s', notes: 'Best café in town', updated_at: '2026-11-05', deleted_at: null }],
    buckets: [{ id: 'b1', name: 'Restaurant reviews', position: 0, deleted_at: null }],
    journal: [{ id: 'j1', date: '2026-11-09', body: '<p>Met Sam at the <strong>cafe</strong>.</p>', stats: {}, stats_final: true, auto: false, updated_at: '2026-11-09', deleted_at: null }],
    quests: [{ id: 'q1', title: 'Learn to bake', status: 'open', updated_at: '2026-11-01', deleted_at: null }],
    events: [{ ...newEvent(UID, '2026-11-12', '10:00', 'e1'), title: 'Dentist', notes: 'bring card', updated_at: '2026-11-03' }],
    invites: [],
    me: UID,
    habits: [],
    routines: [],
    itemTags: [
      { id: 'it1', tag_id: 'tag-food', item_type: 'task', item_id: 't1', deleted_at: null },
      { id: 'it2', tag_id: 'tag-food', item_type: 'vault_bucket', item_id: 'b1', deleted_at: null },
    ],
  })

  it('matches every word, ignoring case and accents, across tasks, vault, journal, quests and events', () => {
    expect(fold('Café')).toBe('cafe')
    expect(search(docs, 'CAFE').map((d) => d.id)).toEqual(['t1', 'j1', 'v1']) // title match first, then most recent
    expect(search(docs, 'cafe sam').map((d) => d.type)).toEqual(['journal_entry', 'task'])
    expect(search(docs, 'dentist card')[0]).toMatchObject({ type: 'event', date: '2026-11-12' })
    expect(search(docs, 'bake')[0]).toMatchObject({ type: 'quest' })
    expect(search(docs, '')).toEqual([])
  })

  it('results can be filtered by tag (tags are on tasks, habits and routines), and a tag alone lists everything with it', () => {
    expect(search(docs, 'cafe', f({ tagIds: ['tag-food'] })).map((d) => d.id)).toEqual(['t1'])
    expect(search(docs, '', f({ tagIds: ['tag-food'] })).map((d) => d.id)).toEqual(['t1', 'b1'])
  })

  it('a tagged bucket is listed in The Vault only for its tags, never for words or item filters (SPEC §5 Bucket tags)', () => {
    expect(search(docs, '', f({ tagIds: ['tag-food'] })).find((d) => d.id === 'b1')).toMatchObject({ type: 'vault_item', bucket: true })
    expect(search(docs, 'restaurant').map((d) => d.id)).toEqual([])
    expect(search(docs, '', f({ tagIds: ['tag-food'], important: true })).map((d) => d.id)).toEqual([])
  })

  it('a result shows the words around what was found, without formatting', () => {
    expect(snippet(search(docs, 'cafe').find((d) => d.id === 'j1')!, 'cafe')).toBe('Met Sam at the cafe.')
  })

  it('SPEC §5 Locking my journal: writing still encrypted on this device is left out, not searched as gibberish', () => {
    const locked = searchDocs({
      tasks: [], vaultItems: [], buckets: [], quests: [], events: [], invites: [], me: UID, habits: [], routines: [], itemTags: [],
      journal: [{ id: 'j2', date: '2026-11-08', body: 'enc:v1:c2VjcmV0', tomorrow: '<p>call Sam</p>', stats: {}, stats_final: true, auto: false, deleted_at: null }],
    })
    expect(search(locked, 'enc')).toEqual([])
    expect(search(locked, 'sam').map((d) => d.id)).toEqual(['j2'])
  })

  it('SPEC §5 Global search, Important: Journal with Important lists only days I marked Important, newest day first, or the ones matching my words; a locked one is still listed by date', () => {
    const entry = (id: string, date: string, body: string, important: boolean, updated_at: string) => ({ id, date, body, important, stats: {}, stats_final: true, auto: false, updated_at, deleted_at: null })
    const marked = searchDocs({
      tasks: [{ id: 't1', title: 'An insight to act on', due_date: null, status: 'open', source: 'manual', updated_at: '2026-11-20', deleted_at: null }],
      vaultItems: [], buckets: [], quests: [], events: [], invites: [], me: UID, habits: [], routines: [], itemTags: [],
      journal: [
        entry('old', '2026-11-01', '<p>An insight about sleep</p>', true, '2026-11-25'),
        entry('new', '2026-11-20', '<p>Talked to Sam</p>', true, '2026-11-20'),
        entry('plain', '2026-11-21', '<p>An insight, not marked</p>', false, '2026-11-21'),
        entry('locked', '2026-11-10', 'enc:v1:c2VjcmV0', true, '2026-11-10'),
      ],
    })
    const journalImportant = f({ type: 'journal_entry', important: true })
    expect(search(marked, '', journalImportant).map((d) => d.id)).toEqual(['new', 'locked', 'old'])
    expect(search(marked, 'insight', journalImportant).map((d) => d.id)).toEqual(['old'])
    expect(search(marked, 'insight').map((d) => d.id)).toEqual(['old', 't1', 'plain']) // without the filter, unmarked days are found too (Important first)
    expect(search(marked, '2026-11-10').map((d) => d.id)).toEqual([]) // a locked day isn't found by words, only listed
  })

  it('SPEC §5 Shared events: an event I said No to or dropped out of is not found; one I said Yes to is', () => {
    const HOST = '99999999-2222-4333-8444-555555555555'
    const party = (id: string) => ({ ...newEvent(HOST, '2026-11-20', '19:00', id), title: 'Party' })
    const invited = searchDocs({
      tasks: [], vaultItems: [], buckets: [], quests: [], journal: [], habits: [], routines: [], itemTags: [], me: UID,
      events: [party('yes'), party('no'), party('dropped')],
      invites: (['yes', 'no', 'dropped'] as const).map((r) => ({ id: `i-${r}`, event_id: r, response: r, deleted_at: null })),
    })
    expect(search(invited, 'party').map((d) => d.id)).toEqual(['yes'])
  })

  describe('SPEC §5 Global search and tags, Filters', () => {
    const many = searchDocs({
      tasks: [
        { id: 'high', title: 'Pay rent', priority: 3, due_date: null, status: 'open', source: 'manual', updated_at: '2026-11-01', created_at: '2026-11-01', deleted_at: null },
        { id: 'done', title: 'Pay phone', priority: 1, due_date: null, status: 'done', source: 'manual', updated_at: '2026-11-03', created_at: '2026-11-03', deleted_at: null },
        { id: 'paid', title: 'Paid the tax', priority: 3, due_date: null, status: 'done', source: 'manual', updated_at: '2026-10-01', created_at: '2026-10-01', deleted_at: null },
        { id: 'gone', title: 'Pay gym', priority: 1, due_date: null, status: 'cancelled', source: 'manual', updated_at: '2026-11-04', created_at: '2026-11-04', deleted_at: null },
      ],
      vaultItems: [
        { id: 'milk', bucket_id: 'shop', title: 'Milk to pay for', checked: true, updated_at: '2026-11-05', created_at: '2026-11-05', deleted_at: null },
        { id: 'luigi', bucket_id: 'food', title: 'Luigi’s', rating: 4, important: true, updated_at: '2026-11-02', created_at: '2026-11-02', deleted_at: null },
        { id: 'thai', bucket_id: 'food', title: 'Thai Garden', updated_at: '2026-11-06', created_at: '2026-11-06', deleted_at: null },
      ],
      buckets: [{ id: 'shop', name: 'Shopping list', position: 0, checkable: true, deleted_at: null }, { id: 'food', name: 'Restaurants', position: 1, deleted_at: null }],
      journal: [], quests: [], events: [], invites: [], me: UID, routines: [], itemTags: [],
      habits: [{ id: 'meds', title: 'Take meds', is_priority: true, start_date: '2026-11-01', weekdays: [1], updated_at: '2026-11-01', deleted_at: null }],
    })
    const ids = (filters: Partial<SearchFilters>, words = '') => search(many, words, f(filters)).map((d) => d.id)

    it.each([
      ['Important: open High tasks, priority habits and starred Vault items', { important: true }, ['high', 'luigi', 'meds']],
      ['one type', { type: 'vault_item' }, ['luigi', 'thai', 'milk']],
      ['buckets', { type: 'vault_item', bucketIds: ['food'] }, ['luigi', 'thai']],
      ['open tasks', { taskState: 'open' }, ['high']],
      ['done tasks (cancelled ones only with neither)', { taskState: 'done' }, ['done', 'paid']],
      ['not checked off', { type: 'vault_item', notChecked: true }, ['luigi', 'thai']],
      ['rated', { rated: true }, ['luigi']],
    ] as const)('%s', (_name, filters, expected) => {
      expect(ids(filters as Partial<SearchFilters>).sort()).toEqual([...expected].sort())
    })

    it('Important items come first, then title matches, then the newest', () => {
      expect(ids({}, 'pay')).toEqual(['high', 'milk', 'gone', 'done'])
    })

    it('the Filters button counts what is on', () => {
      expect(filterCount(emptyFilters())).toBe(0)
      expect(filterCount(f({ type: 'task', important: true, tagIds: ['a', 'b'] }))).toBe(4)
    })

    it('short groups: under All each type shows its best 5 and how many there are; one type shows all', () => {
      const hits = Array.from({ length: 7 }, (_, i) => ({ ...many[0]!, id: `t${i}` }))
      expect(groupResults(hits, 'all')[0]).toMatchObject({ type: 'task', total: 7 })
      expect(groupResults(hits, 'all')[0]!.items).toHaveLength(5)
      expect(groupResults(hits, 'task')[0]!.items).toHaveLength(7)
    })

    it('Before I type: the 5 newest tasks, Vault items, quests and events I made', () => {
      expect(recentlyAdded(many, 3).map((d) => d.id)).toEqual(['thai', 'milk', 'gone'])
      // Not what a connection added to a shared bucket, or an event someone else made.
      const shared = searchDocs({
        tasks: [], journal: [], quests: [], habits: [], routines: [], itemTags: [], me: UID,
        invites: [{ id: 'inv', user_id: UID, event_id: 'party', response: 'yes', deleted_at: null }],
        buckets: [{ id: 'food', name: 'Restaurants', position: 0, deleted_at: null }],
        vaultItems: [
          { id: 'mine', bucket_id: 'food', title: 'Thai Garden', added_by: UID, created_at: '2026-11-01', deleted_at: null },
          { id: 'bobs', bucket_id: 'food', title: 'Pho Place', added_by: 'bob', created_at: '2026-11-02', deleted_at: null },
        ],
        events: [{ ...newEvent('bob', '2026-11-12', '10:00', 'party'), created_at: '2026-11-03' }],
      })
      expect(recentlyAdded(shared).map((d) => d.id)).toEqual(['mine'])
    })
  })

  describe('SPEC §5 Suggested filters as I type and #tags in the box', () => {
    const tags = [{ id: 'dnd', name: 'D&D' }, { id: 'home', name: 'house' }]
    const buckets = [{ id: 'food', name: 'Restaurants' }]
    const options = { tags, buckets, typeNames: messages.search.types }

    it('offers a tag, bucket or type whose whole name I typed, at most two, never one already on', () => {
      expect(suggestFilters('d&d session notes', options, emptyFilters())).toEqual([{ kind: 'tag', id: 'dnd', name: 'D&D', words: 'D&D' }])
      expect(suggestFilters('houses', options, emptyFilters())).toEqual([])
      expect(suggestFilters('tacos restaurants', options, emptyFilters()).map((s) => s.kind)).toEqual(['bucket'])
      expect(suggestFilters('vault tacos', options, emptyFilters()).map((s) => s.id)).toEqual(['vault_item'])
      expect(suggestFilters('d&d house tasks', options, emptyFilters())).toHaveLength(2)
      expect(suggestFilters('d&d', options, f({ tagIds: ['dnd'] }))).toEqual([])
    })

    it('choosing a suggestion takes its words out of the box', () => {
      expect(withoutWords('D&D session notes', 'd&d')).toBe('session notes')
      expect(withoutWords('the best Restaurants nearby', 'restaurants')).toBe('the best nearby')
      expect(withoutWords('the vault list', 'the vault')).toBe('list')
      expect(withoutWords('my  The   Vault ideas', 'the vault')).toBe('my ideas')
    })

    it('a whole #tag and a space becomes that tag; a #word that is not a tag stays as words', () => {
      expect(takeHashTags('#D&D ', tags)).toEqual({ query: '', tagIds: ['dnd'] })
      expect(takeHashTags('notes #house roof', tags)).toEqual({ query: 'notes roof', tagIds: ['home'] })
      expect(takeHashTags('#hou', tags)).toEqual({ query: '#hou', tagIds: [] })
      expect(takeHashTags('#garden plans', tags)).toEqual({ query: '#garden plans', tagIds: [] })
      expect(typingTag('notes #ho')).toBe('ho')
      expect(typingTag('notes #')).toBe('')
      expect(typingTag('notes #house roof')).toBeNull()
    })
  })
})
