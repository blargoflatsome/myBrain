<template>
  <AppPage>
    <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
    <p v-if="uses.length" class="text-sm text-muted">{{ m.intro }}</p>
    <p v-else class="text-muted">{{ m.empty }}</p>
    <!-- SPEC §2 Undo in place: a renamed tag moves to its new place in A to Z, so its Undo shows here. -->
    <UndoLine v-for="l in undoable.ownLines()" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
    <ul class="flex flex-col gap-2">
      <template v-for="{ key, row: u, line } in undoable.placed(rows)" :key="key">
        <UndoLine v-if="line" :line="line" @undo="(el) => undoable.run(line, el)" />
        <li v-else-if="u" class="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3" data-testid="tag-row">
          <!-- SPEC §2 Rows look alike: the title opens the tag's window, the trash can deletes it with Undo. -->
          <AppButton kind="bare" class="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-0.5 text-left" @click="editing = u.tag">
            <span class="max-w-full font-medium break-words" data-testid="tag-name">#{{ u.tag.name }}</span>
            <span class="text-xs text-muted" data-testid="tag-counts">{{ m.counts(u.counts) }}</span>
          </AppButton>
          <RowDelete :label="m.deleteLabel(u.tag.name)" @click="remove(u.tag)" />
        </li>
      </template>
    </ul>
    <TagEditor :tag="editing" :tags="uses.map((u) => u.tag)" @rename="rename" @merge="merge" @delete="remove" @search="showItems" @close="editing = null" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Tags page: every tag A to Z with what it's on; tap one to open its window (rename, merge, delete, or see
// everything on it in Search); the trash can deletes it. Each change happens straight away with Undo (SPEC §2 Calm by design).
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { readTables } from '@/sync/db'
import { useDeviceQuery } from '@/sync/useRows'
import { computed, ref } from 'vue'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import RowDelete from '@/components/RowDelete.vue'
import TagEditor from '@/tags/components/TagEditor.vue'
import { useBrainStore } from '@/stores/brain'
import { useSearchStore } from '@/stores/search'
import { cleanTagName, tagUsage, type TagUse } from '@/tags/rules'
import { messages } from '@/messages'
import type { TagRow } from '@/sync/types'
import { loadVisibleBuckets } from '@/vault/sharing'

const brain = useBrainStore()
const search = useSearchStore()
const undoable = useUndoInPlace()
const m = messages.tagsPage
const editing = ref<TagRow | null>(null)

const uses = useDeviceQuery<TagUse[]>(async (db, me) => {
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id))
  const t = await readTables(db, { tags: 'tags', links: 'item_tags', tasks: 'tasks', habits: 'habits', routines: 'routines', quests: 'quests' })
  // Only buckets I can see count: a bucket I left or lost access to is gone from my Vault (SPEC §5 Shared Vaults).
  return tagUsage(t.tags, t.links, { task: ids(t.tasks), habit: ids(t.habits), routine: ids(t.routines), quest: ids(t.quests), vault_bucket: ids(await loadVisibleBuckets(db, me)) })
}, [])
const rows = computed(() => uses.value.map((u) => ({ ...u, id: u.tag.id })))
const placeOf = (tag: TagRow) => ({ row: { id: tag.id, in: rows.value } })

/** Returns the tag a new name clashes with, so the window can offer to merge. */
async function rename(tag: TagRow, name: string, done: (clash: TagRow | null) => void) {
  const result = await brain.renameTag(tag, name)
  if (result && 'clash' in result) return done(result.clash)
  done(null)
  editing.value = null
  if (result) undoable.offer(m.renamed(tag.name, cleanTagName(name)), result.undo)
}
async function merge(from: TagRow, into: TagRow) {
  const place = placeOf(from)
  editing.value = null
  undoable.offer(m.merged(from.name, into.name), await brain.mergeTags(from.id, into.id), place)
}
/** The window's Show everything tagged: Search opens already filtered to the tag. */
function showItems(tag: TagRow) {
  editing.value = null
  search.open({ tagIds: [tag.id] })
}
async function remove(tag: TagRow) {
  const place = placeOf(tag)
  editing.value = null
  undoable.offer(m.deleted(tag.name), await brain.deleteTag(tag.id), place)
}
</script>
