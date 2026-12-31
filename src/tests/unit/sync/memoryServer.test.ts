import { describe, expect, it } from 'vitest'
import { MemoryServer, type Row } from '../../support/memoryServer'
import { habitLogRow } from '../../support/rows'

const row = (value: object) => value as Row

// Other tests trust the stand-in server to say no where the real one does, or they pass without checking anything.
describe('The in-memory server refuses what the database refuses', () => {
  it.each([
    ['a column the table does not have', 'quests', { id: 'q', title: 'x', minutes: 60 }, /'minutes' column of 'quests'/],
    ['a column a later migration dropped', 'quests', { id: 'q', title: 'x', estimated_minutes: 60 }, /'estimated_minutes' column/],
    ['a completed day with no check-in time', 'habit_logs', { ...habitLogRow({ habit_id: 'h', date: '2026-11-10' }), completed_at: null }, /habit_logs_check/],
    ['a missed day with a check-in time', 'habit_logs', { ...habitLogRow({ habit_id: 'h', date: '2026-11-10' }), status: 'missed' }, /habit_logs_check/],
    ['a tag on something that takes none', 'item_tags', { id: 'i', tag_id: 't', item_type: 'journal_entry', item_id: 'j' }, /item_tags_item_type_check/],
  ])('%s, uploaded or seeded', (_, table, bad, why) => {
    const server = new MemoryServer()
    expect(() => server.save(table, [row(bad)])).toThrow(why)
    expect(() => server.seed(table, [row(bad)])).toThrow(why)
    expect(() => server.tables[table]!.set('x', row(bad))).toThrow(why)
    expect(server.tables[table]!.size).toBe(0)
  })

  it('the lifetime tally from the app, which only the server writes', () => {
    const server = new MemoryServer()
    server.seed('lifetime_tally', [{ id: 'tally', tasks_created: 1 }])
    expect(() => server.save('lifetime_tally', [{ id: 'tally', tasks_created: 2 }])).toThrow(/permission denied/)
  })

  it('a whole upload when one of its rows is refused, the good ones included', () => {
    const server = new MemoryServer()
    const good = habitLogRow({ habit_id: 'h', date: '2026-11-09' })
    expect(() => server.save('habit_logs', [row(good), row({ ...good, id: 'bad', status: 'missed' })])).toThrow(/habit_logs_check/)
    expect(server.tables.habit_logs!.size).toBe(0)
  })
})

describe('The in-memory server saves uploads as the database does', () => {
  it('a field no uploaded row has keeps its value; one only some rows have is emptied on the others', () => {
    const server = new MemoryServer()
    server.seed('tasks', [{ id: 't1', title: 'one', notes: 'kept' }, { id: 't2', title: 'two', notes: 'kept' }])
    server.save('tasks', [{ id: 't1', title: 'uno' }])
    expect(server.tables.tasks!.get('t1')).toMatchObject({ title: 'uno', notes: 'kept' })
    server.save('tasks', [{ id: 't1', title: 'one', notes: 'new' }, { id: 't2', title: 'two' }])
    expect(server.tables.tasks!.get('t2')).toMatchObject({ notes: null })
  })
})
