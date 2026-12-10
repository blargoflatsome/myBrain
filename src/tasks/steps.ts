// A task's steps (SPEC §5 Tasks, Steps): the checklist in its notes, read and changed without the formatting editor.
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

/** The notes with one step (by its `index`) ticked or unticked. */
export function setStepDone(notes: string, index: number, done: boolean): string {
  const body = parse(notes)
  const item = body.querySelectorAll(ITEM)[index]
  if (!item) return notes
  item.setAttribute('data-checked', String(done))
  const box = item.querySelector(':scope > label > input[type="checkbox"]')
  if (box) {
    if (done) box.setAttribute('checked', '')
    else box.removeAttribute('checked')
  }
  return body.innerHTML
}

function newItem(doc: Document, text: string): HTMLLIElement {
  const li = doc.createElement('li')
  li.setAttribute('data-type', 'taskItem')
  li.setAttribute('data-checked', 'false')
  const label = doc.createElement('label')
  const box = doc.createElement('input')
  box.setAttribute('type', 'checkbox')
  label.append(box, doc.createElement('span'))
  const div = doc.createElement('div')
  const p = doc.createElement('p')
  p.textContent = text
  div.append(p)
  li.append(label, div)
  return li
}

/** The notes with a step added at the end of their last checklist, or a new checklist at the end. */
export function addStep(notes: string | null | undefined, text: string): string {
  const body = parse(notes ?? '')
  const lists = [...body.querySelectorAll(LIST)].filter((l) => !l.parentElement?.closest(LIST))
  const last = lists[lists.length - 1]
  if (last) last.append(newItem(body.ownerDocument, text))
  else {
    const ul = body.ownerDocument.createElement('ul')
    ul.setAttribute('data-type', 'taskList')
    ul.append(newItem(body.ownerDocument, text))
    body.append(ul)
  }
  return body.innerHTML
}

/** The steps not done yet, for Break it down: each becomes a routine step. */
export function openSteps(notes: string | null | undefined): string[] {
  return stepsIn(notes).filter((s) => !s.done).map((s) => s.text)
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
