<template>
  <div class="flex min-w-0 flex-col" :class="inline ? '' : 'min-h-0 flex-1'" data-testid="vault-talk">
    <!-- In its own window only this part scrolls; inside the item editor the whole window does, and the box sticks to its foot. -->
    <div :class="inline ? 'pb-3' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4'" class="flex flex-col gap-3" data-testid="comments-scroll">
      <slot />
      <ChoiceChips v-if="threads.length > 1" :label="m.sort" label-hidden :options="sortOptions" :model-value="sort" test-id="comments-sort" @update:model-value="setSort" />
      <p v-if="!threads.length && !undoable.lines.value.length" class="text-muted">{{ m.empty }}</p>
      <ul class="flex flex-col gap-3">
        <template v-for="{ key, row: t, line } in undoable.placed(threads)" :key="key">
          <UndoLine v-if="line" :line="line" @undo="(el) => undoable.run(line, el)" />
          <li v-else-if="t" class="flex min-w-0 flex-col gap-2" data-testid="comment-thread">
            <VaultCommentRow v-if="t.comment" v-bind="rowProps(t.comment)" @like="brain.toggleCommentLike(t.comment)" @reply="startReply(t.id, t.comment)" @edit="startEdit(t.comment)" @delete="remove(t.comment, threads, 'main')" />
            <UndoLine v-else-if="lineFor(t.id)" :line="lineFor(t.id)!" tag="div" @undo="(el) => undoable.run(lineFor(t.id)!, el)" />
            <p v-else class="p-2 text-sm text-muted italic" data-testid="comment-gone">{{ m.gone }}</p>
            <ul v-if="undoable.placed(t.replies, t.id).length" class="ml-4 flex min-w-0 flex-col gap-2 border-l border-line pl-2">
              <template v-for="{ key: replyKey, row: r, line: replyLine } in undoable.placed(t.replies, t.id)" :key="replyKey">
                <UndoLine v-if="replyLine" :line="replyLine" @undo="(el) => undoable.run(replyLine, el)" />
                <li v-else-if="r" class="min-w-0">
                  <VaultCommentRow v-bind="rowProps(r)" @like="brain.toggleCommentLike(r)" @reply="startReply(t.id, r)" @edit="startEdit(r)" @delete="remove(r, t.replies, t.id)" />
                </li>
              </template>
            </ul>
          </li>
        </template>
      </ul>
    </div>

    <form class="flex flex-col gap-1 border-t border-line" :class="inline ? 'sticky bottom-0 bg-surface py-3' : 'p-3'" novalidate @submit.prevent="send">
      <div v-if="doing" class="flex items-center justify-between gap-2 text-sm text-muted">
        <span class="min-w-0 truncate" data-testid="comment-doing">{{ doing }}</span>
        <AppButton kind="link" class="shrink-0" @click="stopDoing">{{ m.cancel }}</AppButton>
      </div>
      <div class="flex items-end gap-2">
        <TextArea
          ref="box"
          v-model="text"
          v-field-error="error"
          class="max-h-32 resize-none [field-sizing:content]"
          rows="1"
          :maxlength="COMMENT_MAX"
          :aria-label="boxLabel"
          :placeholder="boxLabel"
          @keydown.ctrl.enter.prevent="send"
          @keydown.meta.enter.prevent="send"
        />
        <AppButton kind="primary" type="submit" class="shrink-0">{{ editing ? m.save : m.send }}</AppButton>
      </div>
      <FieldError :of="error" />
    </form>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 The Vault, Comments: the conversation about one item, in its own window (VaultComments) and in the item
// editor's Comments fold-out. One writing box, always in view, for a new comment, a reply or an edit. Built only while
// it's on screen (its alerts count as seen from then), and anew for each item.
import { computed, reactive, ref, watch } from 'vue'
import { announce } from '@/a11y/announce'
import { focusHere, untilShown } from '@/a11y/focus'
import AppButton from '@/components/AppButton.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import FieldError from '@/components/FieldError.vue'
import TextArea from '@/components/TextArea.vue'
import UndoLine from '@/components/UndoLine.vue'
import { useFieldError, vFieldError } from '@/composables/useFieldError'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { messages } from '@/messages'
import { useAlerts } from '@/notifications/useAlerts'
import { useBrainStore } from '@/stores/brain'
import { useProfileStore } from '@/stores/profile'
import type { VaultCommentRow as Comment, VaultItemRow } from '@/sync/types'
import { useRows } from '@/sync/useRows'
import { readKey, writeKey } from '@/ui/storage'
import { COMMENT_MAX, commentThreads, likesOf, unseenAlerts, type CommentSort } from '@/vault/comments'
import { useVaultPeople } from '@/vault/useVaultPeople'
import VaultCommentRow from '@/vault/components/VaultCommentRow.vue'

// Unsent comments, per person and item, until the page is loaded again: closing a window doesn't lose one.
const drafts = reactive<Record<string, string>>({})

/** `linked`: the comment an alert's link named. `inline`: inside the item editor. */
const props = withDefaults(defineProps<{ item: VaultItemRow; linked?: string | null; inline?: boolean }>(), { linked: null })
const m = messages.vault.comments
const SORT_KEY = 'my-brain:comment-sort'

const brain = useBrainStore()
const me = computed(() => brain.userId ?? '')
const itemId = computed(() => props.item.id)
const rows = useRows((db) => db.vault_comments.where('item_id').equals(itemId.value).toArray(), [itemId], { includeDeleted: true })
const likes = useRows('vault_comment_likes')
const { alerts } = useAlerts()

const sort = ref<CommentSort>(readKey(SORT_KEY) === 'oldest' ? 'oldest' : 'newest')
const sortOptions = (['newest', 'oldest'] as const).map((value) => ({ value, label: m.sorts[value] }))
function setSort(s: CommentSort) {
  sort.value = s
  writeKey(SORT_KEY, s === 'oldest' ? s : null)
}
const undoable = useUndoInPlace()
// A reply's Undo line stands in its thread, so that thread stays even when nothing else is left in it.
const undoThreads = computed(() => undoable.lines.value.filter((l) => l.list !== 'main').map((l) => l.list))
const threads = computed(() => commentThreads(rows.value.filter((r) => r.item_id === itemId.value), sort.value, undoThreads.value))

// ---------- What's new ----------
const fresh = reactive(new Set<string>())
// Reading them here counts their alerts as seen, also ones that arrive while they're open.
watch(
  () => unseenAlerts(alerts.value, rows.value),
  (unseen) => {
    if (!unseen.length) return
    unseen.forEach((n) => fresh.add(n.item_id!))
    void brain.markNotificationsRead(unseen.map((n) => n.id))
  },
  { immediate: true },
)
/** Bring a comment into view once it's on screen (it may still be downloading). */
async function show(id: string, focus = false) {
  const el = () => document.getElementById(`comment-${id}`)
  if (!(await untilShown(() => !!el()))) return
  if (focus) focusHere(el()!)
  el()!.scrollIntoView({ block: 'nearest' })
}

const profile = useProfileStore()
const people = useVaultPeople()
const pictureOf = (person: string | null | undefined) => (person === me.value ? (profile.shown?.avatar_url ?? null) : people.pictureOf(person))
const rowProps = (c: Comment) => ({ comment: c, likes: likesOf(likes.value, c.id, me.value), me: me.value, picture: pictureOf(c.user_id), fresh: fresh.has(c.id), linked: props.linked === c.id })

// ---------- Writing ----------
const box = ref<InstanceType<typeof TextArea> | null>(null)
const error = useFieldError()
// What I've typed is a draft of the item's; an edit has its own.
const draftKey = computed(() => `${me.value}:${itemId.value}`)
const editText = ref('')
const editing = ref<Comment | null>(null)
const replying = ref<{ thread: string; name: string } | null>(null)
const text = computed({
  get: () => (editing.value ? editText.value : (drafts[draftKey.value] ?? '')),
  set: (value) => {
    if (editing.value) editText.value = value
    else drafts[draftKey.value] = value
  },
})
const doing = computed(() => (editing.value ? m.editing : replying.value ? m.replyingTo(replying.value.name) : ''))
const boxLabel = computed(() => (editing.value ? m.editing : replying.value ? m.boxReply : m.boxNew))

function stopDoing() {
  editing.value = null
  replying.value = null
  error.clear()
}
function startReply(thread: string, to: Comment) {
  stopDoing()
  replying.value = { thread, name: to.user_id === me.value ? m.yourself : to.author_name || m.someone }
  box.value?.focus()
}
function startEdit(c: Comment) {
  stopDoing()
  editText.value = c.body
  editing.value = c
  box.value?.focus()
}
// A quick second press belongs to the send before it: after an edit it would post the draft waiting in the box.
const PRESS_AGAIN_MS = 600
let sentAt = 0
async function send() {
  if (!editing.value && performance.now() - sentAt < PRESS_AGAIN_MS) return
  const written = text.value
  if (!written.trim()) return error.refuse(m.needed)
  sentAt = performance.now()
  const edited = editing.value
  const thread = replying.value?.thread ?? null
  // Cleared first, so a second press can't send it twice.
  if (!edited) drafts[draftKey.value] = ''
  stopDoing()
  if (edited) await brain.editComment(edited.id, written)
  const shown = edited ?? (await brain.addComment(props.item, written, thread))
  announce(edited ? m.savedNote : m.sentNote)
  if (shown) await show(shown.id)
}

// ---------- Deleting, with Undo in place (SPEC §2) ----------
const lineFor = (id: string) => undoable.lines.value.find((l) => l.rowId === id)
async function remove(c: Comment, shown: readonly { id: string }[], list: string) {
  if (editing.value?.id === c.id) stopDoing()
  const place = { row: { id: c.id, in: [...shown] }, list }
  undoable.offer(m.deleted, await brain.deleteComment(c.id), place)
}
defineExpose({ show })
</script>
