// Journal writing is formatted text (SPEC §5 Journal): bold, italic, underline, strikethrough, headings, lists,
// checklists, quotes and links. It is stored as HTML limited to those elements, and cleaned before it is shown.
import DOMPurify from 'dompurify'
import { isEncrypted } from '@/journal/crypto'

const ALLOWED_TAGS = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a', 'label', 'input', 'div', 'span']
const ALLOWED_ATTR = ['href', 'target', 'rel', 'type', 'checked', 'disabled', 'data-type', 'data-checked']

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Plain text as formatted text: each line a paragraph, every character shown as written. */
function paragraphs(text: string): string {
  return text
    .split('\n')
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('')
}

/** Entries written before formatting existed are plain text: each line becomes a paragraph. */
export function toEditorHtml(body: string): string {
  if (!body) return ''
  if (body.trimStart().startsWith('<')) return body
  return paragraphs(body)
}

let hooked = false
function purifier() {
  // The only form control the editor makes is a checklist box: any other input (a password box, a button) is removed.
  if (!hooked) {
    DOMPurify.addHook('uponSanitizeElement', (node, data) => {
      if (data.tagName === 'input' && (node as Element).getAttribute?.('type') !== 'checkbox') node.parentNode?.removeChild(node)
    })
    hooked = true
  }
  return DOMPurify
}

/** Only the formatting the editor offers survives; scripts, styles and event handlers are removed. Links open safely. */
export function cleanHtml(html: string): string {
  // On the server (the assistant connector, SPEC §10) DOMPurify has no browser to work in, so only the words are
  // kept, each line a plain paragraph: nothing written there can carry markup.
  if (!DOMPurify.isSupported) {
    const lines = textLines(toEditorHtml(html)).trim()
    return lines ? paragraphs(lines) : ''
  }
  // Links may only be web, email or phone links. `type` is listed as safe so a checklist box keeps type="checkbox"
  // (with a strict link rule, DOMPurify otherwise drops any attribute whose value doesn't look like an allowed link);
  // the hook above already removes every input that isn't a checkbox.
  const clean = purifier().sanitize(toEditorHtml(html), {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:)/i,
    ADD_URI_SAFE_ATTR: ['type'],
  })
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  for (const a of doc.querySelectorAll('a')) {
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer nofollow')
  }
  return doc.body.innerHTML
}

/** The words, without formatting (for "did I write anything?" and, later, search). */
export function plainText(html: string): string {
  if (!html) return ''
  // A space after each block, so words in separate paragraphs or list items stay apart.
  const spaced = toEditorHtml(html).replace(/<\/(p|li|h2|h3|blockquote|div)>/g, '$& ')
  const doc = new DOMParser().parseFromString(spaced, 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** Formatted text as plain lines (one per paragraph or list item), for calendar files; plain text is left alone. */
export function textLines(html: string): string {
  if (!html.trimStart().startsWith('<')) return html
  const lined = html.replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|li|h2|h3|blockquote|div)>/g, '$&\n')
  const doc = new DOMParser().parseFromString(lined, 'text/html')
  return (doc.body.textContent ?? '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/** Formatted notes to store (SPEC §5 Formatted notes): cleaned HTML, or null when nothing was written. */
export function storedNotes(html: string | null | undefined): string | null {
  return html ? normalizeBody(html) || null : null
}

/** What to store: cleaned HTML, or '' when nothing was written (an empty editor still holds an empty paragraph). */
export function normalizeBody(html: string): string {
  return plainText(html) ? cleanHtml(html) : ''
}

/** Words in some writing (SPEC §5 Trophies, Words written). */
export function countWords(html: string): number {
  return plainText(html).split(/\s+/).filter(Boolean).length
}

/** The facts kept readable beside the writing, worked out at save (SPEC §5 Locking my journal). */
export function writingFacts(html: string): { word_count: number; has_writing: boolean } {
  const word_count = countWords(html)
  return { word_count, has_writing: word_count > 0 }
}

type Writing = { body: string; has_writing?: boolean; word_count?: number }
/** Whether an entry has writing. Copies saved before these facts were kept are worked out from the writing. */
export function wroteIn(entry: Writing): boolean {
  if (entry.has_writing !== undefined) return entry.has_writing
  return !isEncrypted(entry.body) && !!plainText(entry.body)
}
/**
 * Whether a field holds writing to show: words (an empty paragraph isn't), or encrypted text, which always has some
 * (an empty field stays empty). Unlike wroteIn it reads the field, so writing deleted by Start over doesn't count.
 */
export function written(html: string | null | undefined): boolean {
  return !!html && (isEncrypted(html) || !!plainText(html))
}
/** Words in an entry's writing (same fallback as wroteIn). */
export function wordsIn(entry: Writing): number {
  if (entry.word_count !== undefined) return entry.word_count
  return isEncrypted(entry.body) ? 0 : countWords(entry.body)
}
