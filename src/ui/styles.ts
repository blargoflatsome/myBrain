// Shared Tailwind class lists, so every screen's controls look and behave the same (docs/rules/ui.md).
// Field borders get their contrast colour from style.css (WCAG 1.4.11), whatever border class is used here.

/** A text box, list or date field inside a card or window. */
const field = 'min-h-12 w-full rounded-xl border border-line bg-bg px-3 text-base text-ink'
/** The same, straight on the page background. */
const fieldOnPage = 'min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink'
/** A field's label wrapping its title and the field, stacked. */
export const fieldLabel = 'flex flex-col gap-1 text-sm text-muted'
/** A checkbox drawn in the accent colour. */
export const checkbox = 'size-5 shrink-0 accent-[var(--accent)]'
/** A slightly smaller field for dense forms (availability, people search). */
const fieldCompact = 'min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-ink'
/** The looks of TextInput, TextArea and SelectField, by what they sit on (`custom`: the caller's classes only). */
export const fieldLooks = { card: field, page: fieldOnPage, compact: fieldCompact, custom: '' } as const
export type FieldSurface = keyof typeof fieldLooks
/** A checkbox that affects other people, in orange. */
export const checkboxWarning = 'size-5 shrink-0 accent-[var(--warning)]'

// SPEC §2 Calm by design: a chosen option is a soft tint with a check mark (the .choice-on class adds it), never a
// solid fill that looks like the main button. The same style for every choice in the app.
/** The look of a chosen option, for toggles that don't use chip(). */
export const selected = 'choice-on border-accent bg-accent/10 font-semibold text-ink'
const unselected = 'border-line bg-surface text-ink'

/** A toggle chip, slightly rounded (a choice in a row of choices). */
export const chip = (on: boolean) => ['min-h-11 min-w-11 rounded-md border px-3 text-xs', on ? selected : unselected]
/** A narrow chip for weekday pickers, so seven fit in a row. */
export const dayChip = (on: boolean) => ['min-h-11 min-w-11 rounded-md border px-2 text-xs', on ? selected : unselected]
/** A quieter filter chip: the chosen one gets a soft tint and a check mark (add the check in the template). */
export const filterChip = (on: boolean) => ['min-h-11 rounded-md border px-3 text-xs', on ? selected : unselected]
/** One of two or three side-by-side answers (Yes / No, Going / Maybe / No). */
export const choice = (on: boolean) => ['min-h-11 flex-1 rounded-xl border px-3 font-semibold', on ? selected : 'border-line']

/** The main action of a form or window (Save task, Send). */
const primaryButton = 'min-h-12 rounded-xl bg-accent px-4 font-semibold text-accent-ink'
/** The main action on a card or page section (Up next, From the Vault, Orphans), beside `smallButton`s (SPEC §2 Buttons in a card). */
const primaryButtonSmall = 'min-h-9 rounded-xl bg-accent px-3 text-sm font-semibold text-accent-ink'
/** A secondary action (Close, Cancel, Keep it). */
const secondaryButton = 'min-h-12 rounded-xl border border-line px-4'
/** A secondary action on a card or page section (Something else, Delete, Settings, Clear crossed-off). */
const smallButton = 'min-h-9 rounded-xl border border-line px-3 text-sm'
/** A small action at the end of a list row (Edit, Cancel), the same in every list (SPEC §2 Calm by design). */
const rowAction = 'flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-medium'
/** An on/off button beside a heading, shaped like rowAction (the journal's Important). */
export const rowToggle = (on: boolean) => ['flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium', on ? selected : 'border-line']
/** The "+ New …" button beside a list page's heading: the same on every page (SPEC §2 Adding looks alike). */
export const newButton = 'flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-accent bg-accent/10 px-3 text-sm font-semibold text-ink'
/** The trash can at the end of a list row (SPEC §2 Rows look alike). */
export const rowDelete = 'flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-bg hover:text-ink'
/** The red trash can (SPEC §5 Dashboard: Up next's stuck task). */
export const rowDeleteDanger = 'flex size-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-bg'
/** The quiet Delete link at the bottom of an editor (it asks first or offers Undo). */
const deleteLink = 'self-start text-sm text-danger underline'
const quietLink = 'self-start text-sm text-ink underline'
/** The confirming action of something that affects other people (Cancel event, Drop out): orange, not red (SPEC §2). */
const warningButton = 'min-h-12 rounded-xl bg-warning px-4 font-semibold text-warning-ink'
/** The same as a quiet outlined button, where it starts that action. */
const warningOutline = 'min-h-11 self-start rounded-xl border border-warning px-4 text-sm font-semibold text-warning'
/** The same in red, where it starts removing data (Delete My Account on the Account page). */
const dangerOutline = 'min-h-11 self-start rounded-xl border border-danger px-4 text-sm font-semibold text-danger'
/** The confirming action of something that removes data. */
const dangerButton = 'min-h-12 rounded-xl bg-danger px-4 font-semibold text-danger-ink'

/** The kinds of AppButton (src/components/AppButton.vue), the only place these looks are used. */
export const buttonLooks = {
  primary: primaryButton,
  primarySmall: primaryButtonSmall,
  secondary: secondaryButton,
  small: smallButton,
  row: rowAction,
  danger: dangerButton,
  warning: warningButton,
  warningOutline,
  dangerOutline,
  /** A text link that acts (Select all, Show more): the same size and muted colour everywhere. */
  link: 'min-h-11 text-sm text-muted underline underline-offset-4',
  /** A text link that leads somewhere new (Open the Vault, Search everything). */
  accentLink: 'min-h-11 self-start text-sm font-medium text-accent',
  /** The quiet Delete link at the bottom of an editor (it asks first or offers Undo). */
  delete: deleteLink,
  /** What sits beside that Delete link: the same, in the ordinary text colour (Mark as blocked). */
  quiet: quietLink,
  /** A round icon button (✕, the bell, ‹ ›): a 44 px target. */
  icon: 'flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink',
  /** An outlined square icon button (the header's buttons, a day's ‹ ›). */
  iconOutline: 'flex size-10 min-[360px]:size-11 shrink-0 items-center justify-center rounded-xl border border-line',
  /** No look or layout of its own: a one-off click area (a row that opens, a nav link) styled by its caller. */
  bare: '',
} as const
export type ButtonKind = keyof typeof buttonLooks

/** A window (dialog) box. */
const dialogBox = 'm-auto max-h-(--window-fit) w-[min(100%-2rem,32rem)] rounded-2xl border border-line bg-surface p-0 text-ink backdrop:bg-black/40'
/** A small confirmation window box. */
const confirmBox = 'm-auto max-h-(--window-fit) w-[min(100%-2rem,24rem)] rounded-2xl border border-line bg-surface p-5 text-ink backdrop:bg-black/50'
/** A full-screen window: its contents start below the phone's status bar and its blur (style.css). */
const fullBox = 'm-0 h-dvh max-h-none w-full max-w-none p-0 pt-(--window-top) text-ink [--window-top:var(--status-bar)]'

/** The looks of AppDialog (`custom`: the caller's classes only, like the phone's More panel). */
export const dialogLooks = { window: dialogBox, confirm: confirmBox, full: fullBox, custom: '' } as const

/** The priority dot colours (SPEC §2 Calm by design: muted, always shown with the label). */
export const priorityDot = { high: 'bg-prio-high', medium: 'bg-prio-medium', low: 'bg-prio-low' } as const

/** A Dashboard card and its big number. */
export const card = 'flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5'
/** A card's buttons: always at its bottom, under a line with about 10 px each side (the card's gap above, padding below; SPEC §2 Buttons in a card). */
export const cardActions = 'mt-auto flex flex-wrap gap-2 border-t border-line pt-2.5'
export const bigNumber = 'text-3xl font-bold tabular-nums'
/** A smaller number, for a row of counts like yesterday's. */
export const smallNumber = 'text-xl font-semibold tabular-nums'
