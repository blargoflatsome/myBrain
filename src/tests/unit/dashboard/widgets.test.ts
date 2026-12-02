import { describe, expect, it } from 'vitest'
import { dashboardBlocks, defaultLayout, moveWidget, normalLayout, showWidget, WIDGETS } from '@/dashboard/widgets'

describe('SPEC §5 Dashboard, Widgets', () => {
  it('a saved layout keeps my order and hidden parts; unknown or repeated ones go; a new widget comes back in its usual place', () => {
    const saved = [{ id: 'trophies', hidden: true }, { id: 'upNext' }, { id: 'nope' }, { id: 'upNext', hidden: true }, { id: 'worstDay' }]
    expect(normalLayout(saved).map((p) => p.id)).toEqual(['trophies', 'upNext', 'yesterday', 'important', 'fromVault', 'favorites', 'worstDay', 'postIts'])
    expect(normalLayout(saved).find((p) => p.id === 'trophies')).toEqual({ id: 'trophies', hidden: true })
    expect(normalLayout(saved).find((p) => p.id === 'upNext')).toEqual({ id: 'upNext' })
    expect(normalLayout('garbage')).toEqual(defaultLayout())
    expect(defaultLayout().map((p) => p.id)).toEqual([...WIDGETS])
  })

  it('a widget moves up or down, and can be hidden and shown again', () => {
    const moved = moveWidget(defaultLayout(), 4, 0)
    expect(moved[0]!.id).toBe('important')
    expect(moveWidget(moved, 0, -1)).toBe(moved)
    const hidden = showWidget(moved, 'trophies', false)
    expect(hidden.find((p) => p.id === 'trophies')).toEqual({ id: 'trophies', hidden: true })
    expect(showWidget(hidden, 'trophies', true).find((p) => p.id === 'trophies')).toEqual({ id: 'trophies' })
  })

  it('Days since your worst day and Post Its share a chalkboard only when next to each other; hidden ones are left out', () => {
    expect(dashboardBlocks(defaultLayout()).slice(0, 2)).toEqual([{ kind: 'board', widgets: ['worstDay', 'postIts'] }, { kind: 'widget', id: 'upNext' }])
    const apart = moveWidget(defaultLayout(), 1, 3)
    expect(dashboardBlocks(apart).slice(0, 3)).toEqual([{ kind: 'board', widgets: ['worstDay'] }, { kind: 'widget', id: 'upNext' }, { kind: 'widget', id: 'yesterday' }])
    expect(dashboardBlocks(showWidget(defaultLayout(), 'trophies', false)).some((b) => b.kind === 'widget' && b.id === 'trophies')).toBe(false)
  })
})
