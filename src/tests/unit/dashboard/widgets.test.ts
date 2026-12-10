import { describe, expect, it } from 'vitest'
import {
  dashboardRows,
  defaultLayout,
  dropWidget,
  dropZones,
  layoutRows,
  moveWidget,
  normalLayout,
  ownRow,
  putBeside,
  savedLayout,
  showWidget,
  type DashboardLayout,
} from '@/dashboard/widgets'

const rows = (l: DashboardLayout) => layoutRows(l).map((r) => r.map((p) => p.id).join('|'))

describe('SPEC §5 Dashboard, Widgets', () => {
  it('the default puts From the Vault beside Up next and Important beside Favorite buckets', () => {
    expect(rows(defaultLayout())).toEqual(['chalkboard', 'upNext|fromVault', 'yesterday', 'favorites|important', 'trophies', 'dailyQuest'])
  })

  it.each([
    ['never saved', null],
    ['saved before 2026-12-02 and never changed', ['worstDay', 'postIts', 'upNext', 'yesterday', 'important', 'fromVault', 'favorites', 'trophies'].map((id) => ({ id }))],
  ])('a layout I never changed (%s) follows the default', (_, saved) => {
    expect(normalLayout(saved)).toEqual(defaultLayout())
  })

  it('a changed layout stays as I left it: unknown or repeated parts dropped, a part it doesn’t mention goes at the bottom', () => {
    const saved = [{ id: 'trophies', hidden: true }, { id: 'upNext' }, { id: 'nope' }, { id: 'upNext', hidden: true }, { id: 'yesterday' }, { id: 'important', beside: true }]
    expect(rows(normalLayout(saved))).toEqual(['trophies', 'upNext', 'yesterday|important', 'chalkboard', 'fromVault', 'favorites', 'dailyQuest'])
    expect(normalLayout(saved)[0]).toEqual({ id: 'trophies', hidden: true })
    expect(normalLayout('garbage')).toEqual(defaultLayout())
  })

  it.each([
    ['one hidden: still shown', [{ id: 'trophies' }, { id: 'postIts', hidden: true }, { id: 'upNext' }, { id: 'worstDay' }], { id: 'chalkboard' }],
    ['both hidden: hidden', [{ id: 'trophies' }, { id: 'postIts', hidden: true }, { id: 'worstDay', hidden: true }], { id: 'chalkboard', hidden: true }],
  ])('an old layout’s Days since your worst day and Post Its become the Chalkboard where the first was (%s)', (_, saved, board) => {
    expect(normalLayout(saved)[1]).toEqual(board)
  })

  it('the default is saved as null, so it keeps following the default; a changed one is saved as it is', () => {
    expect(savedLayout(defaultLayout())).toBeNull()
    const changed = showWidget(defaultLayout(), 'trophies', false)
    expect(savedLayout(changed)).toBe(changed)
  })

  it('any part can be dropped above or below a row, or beside any part alone in its row; never into a full row', () => {
    const l = defaultLayout()
    expect(rows(dropWidget(l, 'chalkboard', 'yesterday', 'right'))).toEqual(['upNext|fromVault', 'yesterday|chalkboard', 'favorites|important', 'trophies', 'dailyQuest'])
    expect(rows(dropWidget(l, 'important', 'upNext', 'above'))).toEqual(['chalkboard', 'important', 'upNext|fromVault', 'yesterday', 'favorites', 'trophies', 'dailyQuest'])
    expect(rows(dropWidget(l, 'fromVault', 'upNext', 'left'))[1]).toBe('fromVault|upNext') // swapping sides with its own partner
    expect(dropWidget(l, 'trophies', 'upNext', 'right')).toBe(l)
  })

  it('the drop grid offers a New row bar between rows and Left / Right over parts alone in their row, nothing for full rows or where nothing would move', () => {
    const zones = dropZones(defaultLayout(), 'trophies').map((z) => z.key)
    expect(zones).toEqual(['row-0', 'left-chalkboard', 'right-chalkboard', 'row-1', 'row-2', 'left-yesterday', 'right-yesterday', 'row-3', 'left-dailyQuest', 'right-dailyQuest', 'row-6'])
    // Up next, from its pair: its partner is alone once it leaves, so Left and Right show there, but not its own spot.
    expect(dropZones(defaultLayout(), 'upNext').map((z) => z.key)).toEqual(['row-0', 'left-chalkboard', 'right-chalkboard', 'row-1', 'right-fromVault', 'row-2', 'left-yesterday', 'right-yesterday', 'row-3', 'row-4', 'left-trophies', 'right-trophies', 'row-5', 'left-dailyQuest', 'right-dailyQuest', 'row-6'])
  })

  it('without dragging: arrows move a row at a time (one of a pair steps out), Put left / right joins the row above, Own row splits a pair', () => {
    const l = defaultLayout()
    expect(rows(moveWidget(l, 'fromVault', -1)).slice(1, 3)).toEqual(['fromVault', 'upNext'])
    expect(rows(moveWidget(l, 'yesterday', -1)).slice(1, 3)).toEqual(['yesterday', 'upNext|fromVault'])
    expect(moveWidget(l, 'chalkboard', -1)).toBe(l)
    const split = ownRow(l, 'important')
    expect(rows(split).slice(3)).toEqual(['favorites', 'important', 'trophies', 'dailyQuest'])
    expect(rows(putBeside(split, 'important', 'left')).slice(3)).toEqual(['important|favorites', 'trophies', 'dailyQuest'])
    expect(putBeside(l, 'trophies', 'right')).toBe(l) // the row above is full
  })

  it('a pair with one half hidden draws as one part', () => {
    expect(dashboardRows(defaultLayout()).slice(0, 2)).toEqual([['chalkboard'], ['upNext', 'fromVault']])
    expect(dashboardRows(showWidget(defaultLayout(), 'fromVault', false))[1]).toEqual(['upNext'])
  })
})
