// SPEC §5 Global search and tags: where a found item opens, where it lives. Shared by Search and the Dashboard's
// Important widget, whose rows are Search's rows.
import type { RouteLocationRaw } from 'vue-router'
import { linkTo } from '@/router/links'
import type { SearchDoc, SearchType } from '@/search/search'

const targets: Record<SearchType, (d: SearchDoc) => RouteLocationRaw> = {
  task: (d) => linkTo({ kind: 'task', id: d.id }),
  habit: (d) => linkTo({ kind: 'habit', id: d.id }),
  routine: (d) => linkTo({ kind: 'routine', id: d.id }),
  event: (d) => linkTo({ kind: 'event', id: d.id, date: d.date }),
  journal_entry: (d) => linkTo({ kind: 'journal', date: d.date ?? '' }),
  vault_item: (d) => (d.bucket ? linkTo({ kind: 'bucket', bucket: d.id }) : linkTo({ kind: 'vault_item', id: d.id, bucket: d.bucketId })),
  quest: (d) => linkTo({ kind: 'quest', id: d.id }),
}

/** Where a found item opens. */
export const searchTarget = (doc: SearchDoc): RouteLocationRaw => targets[doc.type](doc)
