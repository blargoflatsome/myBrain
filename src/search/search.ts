// Search (SPEC §5 Global search and tags): runs on the device's copy of my data, so it is instant and works offline.
import type { EventInviteRow, EventRow, HabitRow, ItemTagRow, JournalEntryRow, QuestRow, RoutineRow, TaskRow, VaultBucketRow, VaultItemRow } from '@/sync/types'
import { plainText } from '@/journal/body'
import { isEncrypted } from '@/journal/crypto'
import { myPlace, shownToMe } from '@/events/rules'
import { HIGH, unpaused } from '@/tasks/rules'
import { stepCount } from '@/tasks/steps'
import { stepProgress } from '@/tasks/subtasks'

const readable = (text: string | undefined) => (text && !isEncrypted(text) ? text : '')

/** Everything search finds; tasks, habits, routines, quests and Vault buckets carry tags (a bucket is listed under The Vault). */
export type SearchType = 'task' | 'habit' | 'routine' | 'event' | 'journal_entry' | 'vault_item' | 'quest'

export interface SearchDoc {
  type: SearchType
  id: string
  title: string
  /** The searchable words (title, notes, writing), as typed. */
  body: string
  /** Lower case, without accents, for matching. */
  haystack: string
  tagIds: Set<string>
  updatedAt: string
  /** Where to open it: a date (task, journal, event) or a bucket (vault item). */
  date?: string | null
  bucketId?: string
  context?: string
  /**
   * Marked as mattering (SPEC §5 Global search and tags, Important): an open High task, a priority habit, a starred Vault item
   * or a journal day I marked Important.
   */
  important?: boolean
  /** Tasks: open, done or cancelled. */
  status?: TaskRow['status']
  /** Tasks: paused, itself or with its Parent Task (SPEC §5 Tasks, Blocked). */
  blocked?: boolean
  /** Vault items: in a bucket whose items can be checked off, and whether this one is. */
  checkable?: boolean
  checked?: boolean
  rating?: number | null
  /** Tasks: how many of its steps are done (SPEC §5 Tasks, Steps). */
  steps?: { done: number; total: number } | null
  createdAt: string
  /** Made by someone else: an item a connection added to a shared bucket, or an event I was invited to. */
  byOther?: boolean
  /** A Vault bucket, listed under The Vault only when filtering by tag (SPEC §5 Global search and tags). */
  bucket?: boolean
}

/** Lower case and accents removed, so "Café" matches "cafe". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export interface SearchData {
  tasks: TaskRow[]
  vaultItems: VaultItemRow[]
  buckets: VaultBucketRow[]
  journal: JournalEntryRow[]
  quests: QuestRow[]
  events: EventRow[]
  /** My invites, so an event I said No to or dropped out of isn't found (SPEC §5 Shared events). */
  invites: EventInviteRow[]
  me: string | null
  habits: HabitRow[]
  routines: RoutineRow[]
  itemTags: ItemTagRow[]
}

/** Everything searchable, one document per item. Deleted items, and events no longer on my side, are left out. */
export function searchDocs(data: SearchData): SearchDoc[] {
  const tagsByItem = new Map<string, Set<string>>()
  for (const it of data.itemTags) {
    if (it.deleted_at) continue
    const key = `${it.item_type}:${it.item_id}`
    if (!tagsByItem.has(key)) tagsByItem.set(key, new Set())
    tagsByItem.get(key)!.add(it.tag_id)
  }
  const doc = (type: SearchType, row: { id: string; updated_at?: string; created_at?: string }, title: string, body: string, extra: Partial<SearchDoc> = {}): SearchDoc => ({
    type,
    id: row.id,
    title,
    body,
    haystack: fold(`${title}\n${body}`),
    tagIds: tagsByItem.get(`${type}:${row.id}`) ?? new Set(),
    updatedAt: row.updated_at ?? '',
    createdAt: row.created_at ?? row.updated_at ?? '',
    ...extra,
  })
  const bucketName = new Map(data.buckets.map((b) => [b.id, b.name]))
  const checkable = new Set(data.buckets.filter((b) => b.checkable).map((b) => b.id))
  const active = new Set(unpaused(data.tasks))
  return [
    ...data.tasks
      .filter((t) => !t.deleted_at)
      .map((t) => doc('task', t, t.title, plainText(t.notes ?? ''), { date: t.due_date, status: t.status, blocked: !active.has(t), important: t.status === 'open' && !t.parent_id && (t.priority ?? 1) >= HIGH, steps: stepProgress(t.id, data.tasks) ?? stepCount(t.notes) })),
    ...data.vaultItems.filter((v) => !v.deleted_at).map((v) =>
      doc('vault_item', v, v.title, [plainText(v.notes ?? ''), v.link].filter(Boolean).join('\n'), {
        bucketId: v.bucket_id,
        context: bucketName.get(v.bucket_id),
        important: !!v.important,
        checkable: checkable.has(v.bucket_id),
        checked: !!v.checked,
        rating: v.rating ?? null,
        byOther: !!v.added_by && v.added_by !== data.me,
      }),
    ),
    ...data.journal
      // A locked journal's writing isn't searched until this device unlocks it (SPEC §5 Locking my journal), but an
      // Important day is still listed by its date, though no words find it (its date isn't something I wrote).
      .map((j) => ({ j, words: [readable(j.body), readable(j.tomorrow)].map(plainText).filter(Boolean).join('\n') }))
      .filter(({ j, words }) => !j.deleted_at && (words || j.important))
      .map(({ j, words }) => doc('journal_entry', j, j.date, words, { date: j.date, important: !!j.important, ...(words ? {} : { haystack: '' }) })),
    ...data.quests.filter((q) => !q.deleted_at).map((q) => doc('quest', q, q.title, plainText(q.details ?? ''))),
    ...data.events.filter((e) => shownToMe(e, data.invites, data.me)).map((e) => doc('event', e, e.title, plainText(e.notes ?? ''), { date: e.start_date, byOther: myPlace(e, data.invites, data.me) !== 'mine' })),
    ...data.habits.filter((h) => !h.deleted_at).map((h) => doc('habit', h, h.title, plainText(h.notes ?? ''), { important: !!h.is_priority })),
    ...data.routines.filter((r) => !r.deleted_at).map((r) => doc('routine', r, r.title, '')),
    ...data.buckets.filter((b) => !b.deleted_at).map((b) =>
      doc('vault_item', b, b.name, '', { bucket: true, bucketId: b.id, tagIds: tagsByItem.get(`vault_bucket:${b.id}`) ?? new Set() }),
    ),
  ]
}

// ---------- Filters (SPEC §5 Global search and tags, Filters) ----------

/** What the Filters panel narrows to. Nothing chosen is `emptyFilters()`. */
export interface SearchFilters {
  /** One type, or every type. */
  type: SearchType | 'all'
  important: boolean
  tagIds: string[]
  /** The Vault only. */
  bucketIds: string[]
  /** Tasks only: open or done (cancelled tasks show only with neither). */
  taskState: 'open' | 'done' | null
  /** The Vault only. */
  notChecked: boolean
  rated: boolean
}

export const emptyFilters = (): SearchFilters => ({ type: 'all', important: false, tagIds: [], bucketIds: [], taskState: null, notChecked: false, rated: false })

/** How many filters are on, for the Filters button ("Filters, 2 on"). */
export function filterCount(f: SearchFilters): number {
  return Number(f.type !== 'all') + Number(f.important) + f.tagIds.length + f.bucketIds.length + Number(!!f.taskState) + Number(f.notChecked) + Number(f.rated)
}

/** A type's own filters apply only while that type (or every type) is shown. */
function passes(d: SearchDoc, f: SearchFilters): boolean {
  // A bucket shows only for its tags, and not with a filter about items (Important, a bucket, checked, rated).
  if (d.bucket && (!f.tagIds.length || f.important || f.bucketIds.length || f.notChecked || f.rated)) return false
  if (f.type !== 'all' && d.type !== f.type) return false
  if (f.important && !d.important) return false
  if (!f.tagIds.every((t) => d.tagIds.has(t))) return false
  if (f.bucketIds.length && !(d.type === 'vault_item' && f.bucketIds.includes(d.bucketId ?? ''))) return false
  if (f.taskState && !(d.type === 'task' && d.status === f.taskState)) return false
  if (f.notChecked && !(d.type === 'vault_item' && !(d.checkable && d.checked))) return false
  if (f.rated && !(d.type === 'vault_item' && d.rating)) return false
  return true
}

/**
 * Items matching every word typed (anywhere in the text) and every filter on (SPEC §5 Global search and tags). In
 * each type, Important items come first, then title matches, then the most recently changed (journal days by their
 * date). With no words and no filter, nothing is listed.
 */
export function search(docs: SearchDoc[], query: string, filters: SearchFilters = emptyFilters()): SearchDoc[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length && !filterCount(filters)) return []
  const hits = docs.filter((d) => passes(d, filters) && words.every((w) => d.haystack.includes(w)))
  const inTitle = (d: SearchDoc) => (words.length && words.every((w) => fold(d.title).includes(w)) ? 0 : 1)
  const when = (d: SearchDoc) => (d.type === 'journal_entry' ? (d.date ?? '') : d.updatedAt)
  return hits.sort((a, b) => Number(!!b.important) - Number(!!a.important) || inTitle(a) - inTitle(b) || when(b).localeCompare(when(a)))
}

/** Under every type, each type shows only its best few, with how many there are (SPEC §5 Short groups). */
export const SHORT_GROUP = 5

export interface ResultGroup {
  type: SearchType
  items: SearchDoc[]
  total: number
}

/** Results grouped by type in the usual order; under every type, each group is cut to its best few (`short`). */
export function groupResults(hits: SearchDoc[], type: SearchFilters['type'], short = SHORT_GROUP): ResultGroup[] {
  return RESULT_ORDER.map((t) => {
    const all = hits.filter((h) => h.type === t)
    return { type: t, items: type === 'all' ? all.slice(0, short) : all, total: all.length }
  }).filter((g) => g.total)
}

/** The newest things I made, for Search before I type (SPEC §5 Before I type): tasks, Vault items, quests and events. */
export function recentlyAdded(docs: SearchDoc[], count = 5): SearchDoc[] {
  const kinds = new Set<SearchType>(['task', 'vault_item', 'quest', 'event'])
  return docs
    .filter((d) => kinds.has(d.type) && d.createdAt && !d.byOther && !d.bucket)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, count)
}

// ---------- Suggested filters and #tags in the box (SPEC §5 Global search and tags) ----------

export type FilterSuggestion =
  | { kind: 'tag'; id: string; name: string; words: string }
  | { kind: 'bucket'; id: string; name: string; words: string }
  | { kind: 'type'; id: SearchType; name: string; words: string }

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whether `name` appears in the folded query as whole words (between spaces or the ends). */
function wholeWords(foldedQuery: string, name: string): boolean {
  const n = fold(name).trim()
  return !!n && new RegExp(`(^|\\s)${escapeRe(n)}(?=\\s|$)`).test(foldedQuery)
}

/**
 * Filters the typed words could be instead (at most 2): one of my tags, buckets or a type, by its whole name in any
 * case or accent. Tapping one is always my choice; ignoring it keeps searching the words as text.
 */
export function suggestFilters(
  query: string,
  options: { tags: { id: string; name: string }[]; buckets: { id: string; name: string }[]; typeNames: Record<SearchType, string> },
  filters: SearchFilters,
): FilterSuggestion[] {
  const q = fold(query.replace(/#\S*/g, ' '))
  if (!q.trim()) return []
  const out: FilterSuggestion[] = []
  for (const t of options.tags) if (!filters.tagIds.includes(t.id) && wholeWords(q, t.name)) out.push({ kind: 'tag', id: t.id, name: t.name, words: t.name })
  for (const b of options.buckets) if (!filters.bucketIds.includes(b.id) && wholeWords(q, b.name)) out.push({ kind: 'bucket', id: b.id, name: b.name, words: b.name })
  if (filters.type === 'all') {
    for (const type of RESULT_ORDER) {
      const name = options.typeNames[type]
      // "tasks" or "task", "the vault" or "vault".
      const forms = [name, name.replace(/s$/i, ''), name.replace(/^the\s+/i, '')]
      const hit = forms.find((f) => wholeWords(q, f))
      if (hit) out.push({ kind: 'type', id: type, name, words: hit })
    }
  }
  return out.slice(0, 2)
}

/** The query with a suggestion's words taken out, once, ignoring case and accents. */
export function withoutWords(query: string, words: string): string {
  const target = fold(words).trim().split(/\s+/)
  const parts = query.trim().split(/\s+/)
  // Word by word, so extra spaces between the words typed don't stop the match.
  for (let i = 0; i + target.length <= parts.length; i++) {
    if (target.every((w, k) => fold(parts[i + k]!) === w)) return [...parts.slice(0, i), ...parts.slice(i + target.length)].join(' ')
  }
  return query
}

/** The `#word` being typed at the end of the box, without the #, or null (for tag suggestions). */
export function typingTag(query: string): string | null {
  const m = /(?:^|\s)#([^\s#]*)$/.exec(query)
  return m ? m[1]! : null
}

/**
 * Whole `#name` words already followed by a space become that tag's filter and leave the words (SPEC §5 #tags in the
 * box). A `#word` that isn't one of my tags stays as words.
 */
export function takeHashTags(query: string, tags: { id: string; name: string }[]): { query: string; tagIds: string[] } {
  const tagIds: string[] = []
  const rest = query.replace(/(^|\s)#([^\s#]+)(?=\s)/g, (all, lead: string, name: string) => {
    const tag = tags.find((t) => fold(t.name) === fold(name))
    if (!tag) return all
    tagIds.push(tag.id)
    return lead
  })
  return { query: tagIds.length ? rest.replace(/\s+/g, ' ').trimStart() : query, tagIds }
}

/** A short piece of the text around the first word found, for showing under a result. */
export function snippet(doc: SearchDoc, query: string, size = 90): string {
  const text = doc.body.replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const words = fold(query).split(/\s+/).filter(Boolean)
  const folded = fold(text)
  const at = Math.min(...words.map((w) => folded.indexOf(w)).filter((i) => i >= 0), Infinity)
  if (!Number.isFinite(at) || at < size / 2) return text.length > size ? `${text.slice(0, size).trimEnd()}…` : text
  const start = Math.max(0, at - Math.floor(size / 3))
  const piece = text.slice(start, start + size).trim()
  return `…${piece}${start + size < text.length ? '…' : ''}`
}

export const RESULT_ORDER: SearchType[] = ['task', 'habit', 'routine', 'event', 'journal_entry', 'vault_item', 'quest']
