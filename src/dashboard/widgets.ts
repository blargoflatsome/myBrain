// SPEC §5 Dashboard, Widgets: every part of the Dashboard can be hidden, moved or put beside another. The layout is
// the order of the widgets, which are hidden and which sit beside the one before; it follows me between devices (my
// profile) and is kept on this device too. A layout I never changed is saved as null, so it follows the default.

/** Every widget. The Chalkboard holds Days since your worst day and the Post Its. */
export const WIDGETS = ['chalkboard', 'upNext', 'yesterday', 'important', 'fromVault', 'favorites', 'trophies', 'dailyQuest'] as const
export type WidgetId = (typeof WIDGETS)[number]

export interface WidgetPlace {
  id: WidgetId
  hidden?: boolean
  /** Sits at the right of the widget before it, sharing its row. */
  beside?: boolean
}
export type DashboardLayout = WidgetPlace[]
/** Rows of one or two widgets, top to bottom. */
export type LayoutRow = WidgetPlace[]

const DEFAULT: DashboardLayout = [
  { id: 'chalkboard' },
  { id: 'upNext' },
  { id: 'fromVault', beside: true },
  { id: 'yesterday' },
  { id: 'favorites' },
  { id: 'important', beside: true },
  { id: 'trophies' },
  { id: 'dailyQuest' },
]
/** Earlier defaults: a saved layout equal to one of these was never changed, so it follows today's default. */
const PAST_DEFAULTS: string[][] = [['worstDay', 'postIts', 'upNext', 'yesterday', 'important', 'fromVault', 'favorites', 'trophies']]
/** Before 2026-12-02 the Chalkboard was two widgets. */
const OLD_CHALKBOARD = ['worstDay', 'postIts']

export const defaultLayout = (): DashboardLayout => DEFAULT.map((p) => ({ ...p }))

const isWidget = (id: unknown): id is WidgetId => (WIDGETS as readonly unknown[]).includes(id)
const place = (id: WidgetId, hidden?: boolean, beside?: boolean): WidgetPlace => ({ id, ...(hidden ? { hidden: true } : {}), ...(beside ? { beside: true } : {}) })
const same = (a: DashboardLayout, b: DashboardLayout) => JSON.stringify(a) === JSON.stringify(b)

/** The layout split into its rows. */
export function layoutRows(layout: DashboardLayout): LayoutRow[] {
  const rows: LayoutRow[] = []
  for (const p of layout) {
    const last = rows[rows.length - 1]
    if (p.beside && last?.length === 1) last.push(p)
    else rows.push([p])
  }
  return rows
}

/** Rows back into a layout, with a pair's right-hand widget marked beside. */
function fromRows(rows: LayoutRow[]): DashboardLayout {
  return rows.flatMap((row) => row.map((p, i) => place(p.id, p.hidden, i === 1)))
}

/**
 * A saved layout made safe to use: unknown or repeated widgets dropped. One never changed (null, or equal to an
 * earlier default) is today's default; in a changed one, a widget it doesn't mention (added in a later version) goes
 * at the bottom. The old Days since your worst day and Post Its become the Chalkboard where the first of them was,
 * hidden only if both were.
 */
export function normalLayout(saved: unknown): DashboardLayout {
  if (!Array.isArray(saved)) return defaultLayout()
  const raw = saved.map((p) => (p ?? {}) as { id?: unknown; hidden?: unknown; beside?: unknown })
  const plain = raw.every((p) => p.hidden !== true && p.beside !== true)
  if (plain && PAST_DEFAULTS.some((d) => d.length === raw.length && d.every((id, i) => raw[i]!.id === id))) return defaultLayout()
  const oldBoard = raw.filter((p) => OLD_CHALKBOARD.includes(p.id as string))
  const out: DashboardLayout = []
  for (const { id, hidden, beside } of raw) {
    const board = OLD_CHALKBOARD.includes(id as string)
    const real = board ? 'chalkboard' : id
    if (!isWidget(real) || out.some((x) => x.id === real)) continue
    out.push(place(real, board ? oldBoard.every((p) => p.hidden === true) : hidden === true, !board && beside === true))
  }
  for (const id of WIDGETS) if (!out.some((x) => x.id === id)) out.push({ id })
  return fromRows(layoutRows(out))
}

/** Whether the layout is the default, so it's saved as null and follows the default from then on. */
export const isDefaultLayout = (layout: DashboardLayout) => same(layout, DEFAULT)

/** What to save: null while it's the default. */
export const savedLayout = (layout: DashboardLayout): DashboardLayout | null => (isDefaultLayout(layout) ? null : layout)

/** The rows without one widget, and where it was (its row, and whether it shared it). */
function without(layout: DashboardLayout, id: WidgetId) {
  const rows = layoutRows(layout).map((r) => [...r])
  const r = rows.findIndex((row) => row.some((p) => p.id === id))
  const w = rows[r]!.find((p) => p.id === id)!
  const paired = rows[r]!.length === 2
  if (paired) rows[r] = rows[r]!.filter((p) => p.id !== id)
  else rows.splice(r, 1)
  return { rows, r, w, paired }
}

export type Drop = 'above' | 'below' | 'left' | 'right'

/**
 * The layout with a widget dropped above or below another's row, or beside it (left or right; only beside a widget
 * alone in its row once this one has left). Unchanged when it can't go there or nothing would move.
 */
export function dropWidget(layout: DashboardLayout, id: WidgetId, target: WidgetId, side: Drop): DashboardLayout {
  if (id === target) return layout
  const { rows, w } = without(layout, id)
  const t = rows.findIndex((row) => row.some((p) => p.id === target))
  if (side === 'above') rows.splice(t, 0, [w])
  else if (side === 'below') rows.splice(t + 1, 0, [w])
  else if (rows[t]!.length === 1) rows[t] = side === 'left' ? [w, rows[t]![0]!] : [rows[t]![0]!, w]
  else return layout
  const next = fromRows(rows)
  return same(next, layout) ? layout : next
}

/**
 * The layout with a widget moved a row up (-1) or down (1): one of a pair steps out to its own row on that side of
 * the pair; one alone passes the next row.
 */
export function moveWidget(layout: DashboardLayout, id: WidgetId, step: -1 | 1): DashboardLayout {
  const { rows, r, w, paired } = without(layout, id)
  const at = paired ? (step < 0 ? r : r + 1) : r + step
  if (at < 0 || at > rows.length) return layout
  rows.splice(at, 0, [w])
  return fromRows(rows)
}

/** The layout with a widget joining the row above it on that side (unchanged when that row is full or there is none). */
export function putBeside(layout: DashboardLayout, id: WidgetId, side: 'left' | 'right'): DashboardLayout {
  const rows = layoutRows(layout)
  const r = rows.findIndex((row) => row.some((p) => p.id === id))
  if (r < 1 || rows[r]!.length !== 1) return layout
  return dropWidget(layout, id, rows[r - 1]![0]!.id, side)
}

/** The layout with one of a pair given its own row, just under its partner's. */
export function ownRow(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  const { rows, r, w, paired } = without(layout, id)
  if (!paired) return layout
  rows.splice(r + 1, 0, [w])
  return fromRows(rows)
}

/** The layout with one widget shown or hidden. */
export function showWidget(layout: DashboardLayout, id: WidgetId, shown: boolean): DashboardLayout {
  return layout.map((p) => (p.id === id ? place(id, !shown, p.beside) : p))
}

/**
 * Every place a widget can be dropped while dragging (SPEC §5 Widgets, Arrange: the drop grid): a New row bar
 * before each row and after the last, and Left and Right over each widget alone in its row. Places where nothing
 * would move are left out, and so are bars that land in the same place as the bar before them.
 */
export interface DropZone {
  key: string
  target: WidgetId
  side: Drop
  /** For a New row bar: the row it sits above (rows.length for the bar after the last). */
  row?: number
}
export function dropZones(layout: DashboardLayout, id: WidgetId): DropZone[] {
  const rows = layoutRows(layout)
  const zones: DropZone[] = []
  let lastBar = ''
  const bar = (row: number, target: WidgetId, side: Drop) => {
    const next = dropWidget(layout, id, target, side)
    const key = JSON.stringify(next)
    if (next !== layout && key !== lastBar) zones.push({ key: `row-${row}`, target, side, row })
    lastBar = next === layout ? 'same' : key
  }
  rows.forEach((row, r) => {
    const other = row.find((p) => p.id !== id)
    if (other) bar(r, other.id, 'above')
    for (const p of row) {
      if (p.id === id || row.filter((q) => q.id !== id).length !== 1) continue
      for (const side of ['left', 'right'] as const) if (dropWidget(layout, id, p.id, side) !== layout) zones.push({ key: `${side}-${p.id}`, target: p.id, side })
    }
  })
  const last = rows[rows.length - 1]!.find((p) => p.id !== id) ?? rows[rows.length - 2]?.[0]
  if (last) bar(rows.length, last.id, 'below')
  return zones
}

/** What to draw, in order: rows of one or two shown widgets (a pair with one half hidden is one widget). */
export function dashboardRows(layout: DashboardLayout): WidgetId[][] {
  return layoutRows(layout)
    .map((row) => row.filter((p) => !p.hidden).map((p) => p.id))
    .filter((row) => row.length)
}
