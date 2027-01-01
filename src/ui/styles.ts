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
/** Capture's own box: bigger words, with room at its right for the Speak button. */
const fieldCapture = 'min-h-12 w-full resize-none rounded-xl border border-line bg-surface pr-28 pl-3 text-lg text-ink'
/** Typing inside a box that is already drawn (the tags): no line or fill of its own. `bare` is style.css's mark for that. */
const fieldInside = 'bare min-h-9 bg-transparent px-1 text-base text-ink focus-visible:outline-none'
/** The looks of TextInput, TextArea, SelectField, DateInput and TimeInput, by what they sit on. */
export const fieldLooks = { card: field, page: fieldOnPage, compact: fieldCompact, capture: fieldCapture, inside: fieldInside } as const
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
/** The one thing to do on a screen, bigger to hit (a routine's Completed and Skip, Create a free account). */
const large = 'min-h-14 rounded-xl px-6 text-lg'
/** The main action on a card or page section (Up next, From the Vault, Orphans), beside `smallButton`s (SPEC §2 Buttons in a card). */
const primaryButtonSmall = 'min-h-9 rounded-xl bg-accent px-3 text-sm font-semibold text-accent-ink'
/** A secondary action (Close, Cancel, Keep it). */
const secondaryButton = 'min-h-12 rounded-xl border border-line px-4'
/** A secondary action on a card or page section (Something else, Delete, Settings, Clear crossed-off). */
const smallButton = 'min-h-9 rounded-xl border border-line px-3 text-sm'
/** A smallButton that adds one more row to what is above it (+ Add a step, + Add a habit). */
const addButton = 'min-h-9 rounded-xl border border-dashed border-line px-3 text-sm'
/** A smallButton that offers something new in the row (Connect). */
const smallAccentButton = 'min-h-9 rounded-xl border border-accent px-3 text-sm'
/** A small action at the end of a list row or beside a heading (Edit, Cancel, Tags), the same in every list (SPEC §2 Calm by design). */
const rowAction = 'min-h-11 shrink-0 rounded-xl border px-3 text-sm font-medium'
const paletteChoice = `${rowAction} w-full text-left`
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
/** The same in the accent colour, for a quiet action that should be easy to find (Undo, Arrange). */
const accentOutline = 'min-h-11 min-w-11 rounded-xl border border-accent px-3 text-sm font-semibold text-accent-foreground'
/** A smallButton that starts something unfriendly (Block). */
const smallDangerButton = 'min-h-9 rounded-xl border border-line px-3 text-sm text-danger'
/** An outlined square icon button. */
const iconBox = 'size-10 min-[360px]:size-11 shrink-0 rounded-xl border'
/** One of a few views sharing a bar (Today / Undated / Blocked), and the smaller one over the calendar (Month / Week / Day). */
const tab = 'min-h-11 min-w-fit flex-1 rounded-xl border px-2 text-sm font-medium whitespace-nowrap'
const tabSmall = 'min-h-9 rounded-lg border px-3 text-sm'
/** A button in the writing toolbar (bold, a list). */
const tool = 'min-h-11 min-w-11 rounded-lg px-1.5 text-sm'
const swatch = 'min-h-11 rounded-full border-2 px-4 text-sm font-medium'
/** The confirming action of something that removes data. */
const dangerButton = 'min-h-12 rounded-xl bg-danger px-4 font-semibold text-danger-ink'

/** The kinds of AppButton (src/components/AppButton.vue), the only place these looks are used. */
export const buttonLooks = {
  primary: primaryButton,
  primarySmall: primaryButtonSmall,
  primaryLarge: `${large} bg-accent font-semibold text-accent-ink`,
  secondary: secondaryButton,
  secondaryLarge: `${large} border border-line font-medium`,
  small: smallButton,
  smallAccent: smallAccentButton,
  smallDanger: smallDangerButton,
  add: addButton,
  row: `${rowAction} border-line`,
  paletteChoice: `${paletteChoice} border-line hover:bg-surface`,
  danger: dangerButton,
  warning: warningButton,
  warningOutline,
  dangerOutline,
  accentOutline,
  /** A text link that acts (Select all, Show more): the same size and muted colour everywhere. */
  link: 'min-h-11 text-left text-sm text-muted underline underline-offset-4',
  /** A text link that leads somewhere new (Open the Vault, Search everything). */
  accentLink: 'min-h-11 self-start text-sm font-medium text-accent-foreground',
  /** The quiet Delete link at the bottom of an editor (it asks first or offers Undo). */
  delete: deleteLink,
  /** What sits beside that Delete link: the same, in the ordinary text colour (Mark as blocked). */
  quiet: quietLink,
  /** A round icon button (✕, the bell, ‹ ›): a 44 px target. */
  icon: 'flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink',
  /** An outlined square icon button (the header's buttons, a day's ‹ ›). */
  iconOutline: `flex items-center justify-center ${iconBox} border-line`,
  tab: `${tab} border-transparent text-muted`,
  tabSmall: `${tabSmall} border-transparent text-muted`,
  tool: `${tool} text-ink hover:bg-bg`,
  /** The round arrow either side of a carousel: only on a computer, while the mouse or a key is on the carousel. */
  carouselArrow:
    'size-12 rounded-full border border-line bg-surface text-ink opacity-0 shadow-md transition-opacity group-focus-within/carousel:opacity-100 group-hover/carousel:opacity-100 focus-visible:opacity-100 max-md:hidden',
  /** On a black window (the Focus timer): white outlines, and its round close ✕ with a ring and a bigger target. */
  onBlack: 'min-h-12 rounded-full border border-white/40 px-5 font-semibold text-white hover:bg-white/10',
  iconOnBlack: 'size-12 shrink-0 rounded-full border border-white/40 text-white/80 hover:bg-white/10 hover:text-white',
  /** A black window made small, floating over the page (the minimized Focus timer). */
  blackPill: 'min-h-12 rounded-full bg-black px-4 font-semibold text-white shadow-lg tabular-nums',
  /** On a Post It: drawn in the note's own ink, on its paper. */
  onPaper: 'min-h-11 rounded-xl border border-current/30 px-3 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10',
  /** A sample of a colour to choose; the caller adds only that colour. */
  swatch: `${swatch} border-black/10`,
  /** No look or layout of its own: a click area with no box (a row that opens, a nav link), laid out by its caller. */
  bare: '',
} as const
export type ButtonKind = keyof typeof buttonLooks

/** The check mark brings its own space, so it doesn't also take the button's gap (an icon beside it still fits). */
const checkHugs = 'whitespace-nowrap before:-mr-1.5'
/** The kinds that can be on or off (AppButton's `on`), as they look when on. */
export const buttonLooksOn: { [K in ButtonKind]?: string } = {
  row: `${rowAction} ${selected}`,
  paletteChoice: `${paletteChoice} ${selected}`,
  iconOutline: `flex items-center justify-center ${iconBox} ${selected} ${checkHugs}`,
  tab: `${tab} ${selected} ${checkHugs}`,
  tabSmall: `${tabSmall} ${selected} ${checkHugs}`,
  tool: `${tool} bg-accent text-accent-ink`,
  icon: 'flex size-11 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent-foreground',
  swatch: `${swatch} border-current`,
}

// SPEC §2 Every window is one window. AppDialog is the only place these are used; a new shape is a new size here.
/** Every window: one text colour and one dimming of the page behind it. */
const dialogBase = 'text-ink backdrop:bg-black/40'
/** A window in the middle of the screen, never taller than --window-fit (style.css). */
const centred = `${dialogBase} m-auto max-h-(--window-fit) rounded-2xl border border-line bg-surface`
/** Fills the screen; its contents start below the phone's status bar and its blur, and CloseX also clears the notch when it's turned sideways (style.css). */
const filled = `${dialogBase} m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 pt-(--window-top) [--window-right:var(--notch-right)] [--window-top:var(--status-bar)]`

/** The sizes of AppDialog. */
export const dialogLooks = {
  /** A question with two buttons (Are you sure?). */
  small: `${centred} w-[min(100%-2rem,24rem)]`,
  /** A few lines or one or two fields (Delete my data, Bucket settings). */
  medium: `${centred} w-[min(100%-2rem,28rem)]`,
  /** Everything else: editors, lists, details. */
  standard: `${centred} w-[min(100%-2rem,32rem)]`,
  full: filled,
  /** Full screen on a phone; on a wider screen, a tall window (Capture, Search). */
  fullOnPhone: `${filled} md:m-auto md:h-auto md:max-h-[min(84dvh,var(--window-fit))] md:max-w-xl md:rounded-2xl md:border md:border-line md:[--window-right:0rem] md:[--window-top:0rem]`,
  /** Up from the bottom edge (the phone's More panel). */
  sheet: `${dialogBase} m-0 mt-auto max-h-(--window-fit) w-full max-w-none rounded-t-2xl border border-line bg-surface p-4 pb-[max(1rem,var(--home-bar))]`,
} as const
export type DialogSize = keyof typeof dialogLooks
/** The colours of a window, over any size: the app's own, or black with white words (the Focus timer). */
export const dialogTones = { page: '', black: 'bg-black! text-white!' } as const
export type DialogTone = keyof typeof dialogTones
/** The contents of a full-screen window with one thing on it: in the middle of the whole screen (as much room below as the status bar takes above), scrolling from the top when it doesn't fit. */
export const fullCentre = 'flex min-h-full flex-col items-center justify-center px-6 pb-(--window-top)'
/** The room around the contents of a window in the middle of the screen. */
export const dialogPadding = (size: DialogSize) => (size === 'small' || size === 'medium' || size === 'standard' ? 'p-5' : '')
/** A `fullOnPhone` window that hangs near the top, so it doesn't jump as its results grow (Search). */
export const dialogHung = 'md:mt-[8dvh]'

/** The priority dot colours (SPEC §2 Calm by design: muted, always shown with the label). */
export const priorityDot = { high: 'bg-prio-high', medium: 'bg-prio-medium', low: 'bg-prio-low' } as const

/** A Dashboard card and its big number. */
export const card = 'flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5'
/** A card's buttons: always at its bottom, under a line with about 10 px each side (the card's gap above, padding below; SPEC §2 Buttons in a card). */
export const cardActions = 'mt-auto flex flex-wrap gap-2 border-t border-line pt-2.5'
export const bigNumber = 'text-3xl font-bold tabular-nums'
/** A smaller number, for a row of counts like yesterday's. */
export const smallNumber = 'text-xl font-semibold tabular-nums'
