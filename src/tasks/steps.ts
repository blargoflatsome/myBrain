// The checklist in a task's notes, read for Break it down (SPEC §5 Tasks, Sub-tasks) and counted for its button.
// Notes are the formatting editor's HTML; a checklist item is <li data-type="taskItem" data-checked="true|false">.
import { plainText } from '@/journal/body'

export interface Step {
  text: string
  done: boolean
  /** Its place among the notes' checklist items, for ticking it. */
  index: number
}

const ITEM = 'li[data-type="taskItem"]'
const LIST = 'ul[data-type="taskList"]'

function parse(notes: string): HTMLElement {
  return new DOMParser().parseFromString(`<body>${notes}</body>`, 'text/html').body
}

/** An item's own words, without any steps nested under it. */
function ownText(item: Element): string {
  const copy = item.cloneNode(true) as Element
  copy.querySelectorAll(LIST).forEach((l) => l.remove())
  return plainText(copy.innerHTML).replace(/\s+/g, ' ').trim()
}

/** Every checklist item with words in it, nested ones too, in reading order (an empty line isn't a step). */
export function stepsIn(notes: string | null | undefined): Step[] {
  if (!notes || !notes.includes('taskItem')) return []
  return [...parse(notes).querySelectorAll(ITEM)]
    .map((item, index) => ({ text: ownText(item), done: item.getAttribute('data-checked') === 'true', index }))
    .filter((st) => st.text)
}

/** How many steps are done, out of how many; null when the task has none. */
export function stepCount(notes: string | null | undefined): { done: number; total: number } | null {
  const steps = stepsIn(notes)
  return steps.length ? { done: steps.filter((s) => s.done).length, total: steps.length } : null
}

/**
 * The notes without their checklists (Break it down turns them into sub-tasks, SPEC §5 Tasks, Sub-tasks); null when
 * nothing else is left in them. Nested lists go with the list they are in.
 */
export function withoutChecklists(notes: string | null | undefined): string | null {
  if (!notes) return null
  const body = parse(notes)
  for (const list of [...body.querySelectorAll(LIST)]) if (list.isConnected && !list.parentElement?.closest(LIST)) list.remove()
  return plainText(body.innerHTML).trim() ? body.innerHTML : null
}
