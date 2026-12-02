// SPEC §5 Dashboard, Widgets: every part of the Dashboard can be hidden or moved. The layout is the order of the
// widgets and which are hidden; it follows me between devices (my profile) and is kept on this device too.

/** Every widget, in the usual order. */
export const WIDGETS = ['worstDay', 'postIts', 'upNext', 'yesterday', 'important', 'fromVault', 'favorites', 'trophies'] as const
export type WidgetId = (typeof WIDGETS)[number]

export interface WidgetPlace {
  id: WidgetId
  hidden?: boolean
}
export type DashboardLayout = WidgetPlace[]

export const defaultLayout = (): DashboardLayout => WIDGETS.map((id) => ({ id }))

const isWidget = (id: unknown): id is WidgetId => (WIDGETS as readonly unknown[]).includes(id)

/**
 * A saved layout made safe to use: unknown or repeated widgets dropped, and any widget it doesn't mention (one added
 * in a later version) put back in its usual place, after the widget that comes before it by default.
 */
export function normalLayout(saved: unknown): DashboardLayout {
  if (!Array.isArray(saved)) return defaultLayout()
  const out: DashboardLayout = []
  for (const p of saved) {
    const id = (p as { id?: unknown } | null)?.id
    if (isWidget(id) && !out.some((x) => x.id === id)) out.push({ id, ...((p as WidgetPlace).hidden ? { hidden: true } : {}) })
  }
  WIDGETS.forEach((id, i) => {
    if (out.some((x) => x.id === id)) return
    const before = WIDGETS.slice(0, i).reverse().find((b) => out.some((x) => x.id === b))
    const at = before ? out.findIndex((x) => x.id === before) + 1 : 0
    out.splice(at, 0, { id })
  })
  return out
}

/** The layout with one widget moved up (-1) or down (1). */
export function moveWidget(layout: DashboardLayout, from: number, to: number): DashboardLayout {
  if (from === to || to < 0 || to >= layout.length) return layout
  const next = [...layout]
  const [w] = next.splice(from, 1)
  next.splice(to, 0, w!)
  return next
}

/** The layout with one widget shown or hidden. */
export function showWidget(layout: DashboardLayout, id: WidgetId, shown: boolean): DashboardLayout {
  return layout.map((p) => (p.id === id ? (shown ? { id } : { id, hidden: true }) : p))
}

/**
 * What to draw, in order. Days since your worst day and Post Its share one chalkboard when they're next to each
 * other (in either order), as they always have; apart, each has its own.
 */
export type DashboardBlock = { kind: 'board'; widgets: ('worstDay' | 'postIts')[] } | { kind: 'widget'; id: Exclude<WidgetId, 'worstDay' | 'postIts'> }

export function dashboardBlocks(layout: DashboardLayout): DashboardBlock[] {
  const blocks: DashboardBlock[] = []
  for (const { id } of layout.filter((p) => !p.hidden)) {
    if (id === 'worstDay' || id === 'postIts') {
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'board' && last.widgets.length === 1) last.widgets.push(id)
      else blocks.push({ kind: 'board', widgets: [id] })
    } else blocks.push({ kind: 'widget', id })
  }
  return blocks
}
