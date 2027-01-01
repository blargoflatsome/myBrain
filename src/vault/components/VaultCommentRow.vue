<template>
  <article
    :id="`comment-${comment.id}`"
    class="flex min-w-0 gap-2 rounded-xl p-2"
    :class="[mine ? 'bg-accent/10' : 'bg-bg', linked ? 'outline-2 outline-accent' : '']"
    data-testid="vault-comment"
    :data-mine="mine"
  >
    <UserAvatar :url="picture" />
    <div class="flex min-w-0 flex-1 flex-col">
      <p class="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
        <span class="text-sm font-semibold text-ink [overflow-wrap:anywhere]" data-testid="comment-author">{{ mine ? m.you : who }}</span>
        <time v-if="comment.created_at" :datetime="comment.created_at">{{ momentLabel(comment.created_at) }}</time>
        <span v-if="comment.edited_at">{{ m.edited }}</span>
        <span v-if="fresh" class="rounded-full bg-accent px-2 font-semibold text-accent-ink">{{ m.new }}</span>
      </p>
      <p class="text-sm whitespace-pre-line [overflow-wrap:anywhere]" data-testid="comment-body">{{ comment.body }}</p>
      <div class="flex flex-wrap items-center gap-x-4 text-sm text-muted">
        <AppButton
          v-if="!mine"
          kind="bare"
          class="-ml-2 flex min-h-9 min-w-9 items-center justify-center rounded-lg px-2"
          :class="liked ? 'text-accent-foreground' : ''"
          :aria-pressed="liked"
          :aria-label="m.like(who)"
          @click="emit('like')"
        >
          <AppIcon name="heart" :filled="liked" size="size-5" />
        </AppButton>
        <AppButton kind="bare" class="min-h-9 underline underline-offset-4" :aria-label="m.replyTo(mine ? m.yourself : who)" @click="emit('reply')">{{ m.reply }}</AppButton>
        <template v-if="mine">
          <AppButton kind="bare" class="min-h-9 underline underline-offset-4" :aria-label="m.editThis(start)" @click="emit('edit')">{{ m.edit }}</AppButton>
          <AppButton kind="bare" class="min-h-9 underline underline-offset-4" :aria-label="m.deleteThis(start)" @click="emit('delete')">{{ m.delete }}</AppButton>
        </template>
        <span v-if="likes.length" class="min-w-0 text-xs [overflow-wrap:anywhere]" data-testid="comment-likes">
          <AppIcon v-if="mine" name="heart" filled class="mr-1" />{{ m.likedBy(likers) }}
        </span>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
// SPEC §5 The Vault, Comments: one comment or reply: who said it and when, what they said, its likes, and what I can do
// with it. Mine is tinted and says "You"; only mine can be edited or deleted, and I can't like my own.
import { computed } from 'vue'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { messages } from '@/messages'
import type { VaultCommentLikeRow, VaultCommentRow } from '@/sync/types'
import { momentLabel } from '@/ui/dates'

const props = defineProps<{
  comment: VaultCommentRow
  likes: VaultCommentLikeRow[]
  me: string
  /** The author's Google picture: mine or a connection's. Null shows the person icon. */
  picture: string | null
  /** It had an unseen alert when I opened the comments. */
  fresh: boolean
  /** The one an alert's link named. */
  linked: boolean
}>()
const emit = defineEmits<{ like: []; reply: []; edit: []; delete: [] }>()
const m = messages.vault.comments

const mine = computed(() => props.comment.user_id === props.me)
const who = computed(() => props.comment.author_name || m.someone)
const liked = computed(() => props.likes.some((l) => l.user_id === props.me))
const likers = computed(() => new Intl.ListFormat(undefined, { type: 'conjunction' }).format(props.likes.map((l) => (l.user_id === props.me ? m.youInList : l.liker_name || m.someone))))
// Tells apart the Edit and Delete buttons of several of my comments for screen readers.
const start = computed(() => props.comment.body.slice(0, 40))
</script>
