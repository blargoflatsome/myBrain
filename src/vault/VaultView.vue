<template>
  <AppPage>
    <template v-if="!bucket">
      <PageHeading :heading="m.heading" :intro="m.intro" />
      <form class="flex gap-2" novalidate @submit.prevent="createBucket">
        <TextInput v-model="newBucketName" surface="page" maxlength="200" :aria-label="m.newBucketName" :placeholder="m.newBucketName" />
        <AppButton kind="primary" type="submit" class="shrink-0">{{ m.createBucket }}</AppButton>
      </form>
      <p v-if="!buckets.length" class="text-muted">{{ m.noBuckets }}</p>
      <!-- SPEC §5 Bucket tags: the Tags button (SPEC §2 Tags on every list); sections keep the usual order. -->
      <TagListBar :choices="tagChoices" :view="tagView" @update:view="setTagView" />
      <TagSections :sections="sections" :level="2" :folded="folded" @fold="toggleFold">
        <template #default="{ section }">
          <ul :class="twoColumns ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'" :aria-label="section.tag === undefined ? m.bucketsHeading : undefined">
            <li v-for="b in section.items" :key="b.id" class="flex items-center rounded-2xl border border-line bg-surface" data-testid="vault-bucket">
              <AppButton kind="bare" class="flex min-h-14 flex-1 items-center justify-between gap-3 px-4 text-left" @click="openBucket(b)">
                <span class="flex min-w-0 flex-col">
                  <span class="font-medium [overflow-wrap:anywhere]"><AppIcon v-if="b.starred" name="star" filled class="mr-1 text-star" />{{ b.name }}</span>
                  <span v-if="b.is_default" class="text-xs text-muted" data-testid="bucket-default">{{ m.defaultBucket }}</span>
                  <span v-if="sharingLine(b)" class="text-xs text-muted" data-testid="bucket-sharing-line">{{ sharingLine(b) }}</span>
                </span>
                <span class="shrink-0 text-sm text-muted">{{ m.itemCount(countIn(b)) }}</span>
              </AppButton>
            </li>
          </ul>
        </template>
      </TagSections>
    </template>

    <template v-else>
      <div class="flex flex-col gap-2">
        <AppButton kind="link" class="self-start" @click="router.push({ query: {} })">← {{ m.back }}</AppButton>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h1 class="text-2xl font-bold break-words">{{ bucket.name }}</h1>
            <p v-if="sharingLine(bucket)" class="text-sm text-muted" data-testid="bucket-sharing-line">{{ sharingLine(bucket) }}</p>
          </div>
          <div class="flex shrink-0 gap-2">
            <AppButton
              kind="iconOutline"
              :aria-pressed="!!bucket.starred"
              :aria-label="bucket.starred ? m.unstar(bucket.name) : m.star(bucket.name)"
              :title="m.starHint"
              @click="toggleStar(bucket)"
            >
              <AppIcon name="star" :filled="bucket.starred" size="size-5" :class="bucket.starred ? 'text-star' : 'text-muted'" />
            </AppButton>
            <AppButton kind="small" data-testid="bucket-settings" @click="openSettings(bucket)">{{ m.settings }}</AppButton>
          </div>
        </div>
      </div>

      <form class="flex gap-2" novalidate @submit.prevent="addItem">
        <TextInput v-model="newItem" surface="page" maxlength="500" :aria-label="m.addLabel(bucket.name)" :placeholder="m.addPlaceholder" />
        <AppButton kind="primary" type="submit" class="shrink-0">{{ m.add }}</AppButton>
      </form>

      <p v-if="!bucketItems.length" class="text-muted">{{ m.empty }}</p>
      <!-- SPEC §5 The Vault, Sort and find in a bucket: remembered per bucket on this device. -->
      <!-- A re-sort is announced once, by its result (the chips' aria-pressed says which sort is on). -->
      <p class="sr-only" role="status" data-testid="vault-sorted">{{ sortedNote }}</p>
      <ChoiceChips v-if="bucketItems.length > 1" :label="m.sort" :options="sortOptions" :model-value="shownSort" test-id="vault-sort" @update:model-value="setSort" />
      <label v-if="bucketItems.length >= FIND_IN_BUCKET_FROM" :class="fieldLabel">
        <span class="pb-2">{{ m.find }}</span>
        <TextInput v-model="find" surface="page" type="search" maxlength="200" data-testid="vault-find" />
      </label>
      <p v-if="bucketItems.length && !listedItems.length" class="text-muted">{{ m.allChecked }}</p>
      <p v-else-if="listedItems.length && !shownItems.length" class="text-muted" role="status">{{ m.noneFound }}</p>
      <ul :class="twoColumns ? 'grid grid-cols-2 items-start gap-2' : 'flex flex-col gap-2'">
        <template v-for="{ key, row: i, line } in undoable.placed(shownItems, bucket.id)" :key="key">
          <UndoLine v-if="line" :line="line" @undo="(el) => undoable.run(line, el)" />
          <li
            v-else-if="i"
            class="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3"
            :class="i.checked ? 'text-muted' : ''"
            data-testid="vault-item"
          >
            <ImportantStar class="-my-1 -ml-1" :on="!!i.important" :of="i.title" @update:on="(on) => brain.markVaultItemImportant(i.id, on)" />
            <CheckCircle
              v-if="bucket.checkable"
              role="checkbox"
              :on="!!i.checked"
              :label="i.checked ? m.uncheck(i.title) : m.check(i.title)"
              @click="toggleItem(i)"
            />
            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <AppButton kind="bare" class="text-left font-medium" :class="i.checked ? 'line-through' : ''" :aria-label="m.open(i.title)" @click="editing = i">
                {{ i.title }}
              </AppButton>
              <span v-if="i.rating" class="text-sm text-star" :aria-label="m.stars(i.rating)" role="img"><AppIcon v-for="n in 5" :key="n" name="star" :filled="n <= i.rating" :class="n <= i.rating ? '' : 'text-muted'" /></span>
              <p v-if="i.notes" class="line-clamp-2 text-sm text-muted">{{ plainText(i.notes) }}</p>
              <a
                v-if="i.link"
                :href="linkTarget(i.link).href"
                target="_blank"
                rel="noopener noreferrer"
                class="self-start text-sm text-accent underline"
                :aria-label="`${linkTarget(i.link).kind === 'map' ? m.openMap : m.openLink}: ${linkLabel(i.link)}`"
              ><AppIcon :name="linkTarget(i.link).kind === 'map' ? 'pin' : 'link'" class="mr-1" />{{ linkLabel(i.link) }}</a>
              <!-- The box's last line: comments on the left, who added it in the lower right corner (under the delete button). -->
              <div v-if="hasTalk(i) || addedBySomeoneElse(i, me)" class="-mr-11 flex min-h-11 items-end justify-between gap-2">
                <!-- SPEC §5 The Vault, Comments: on every item of a shared bucket, and wherever there are some already. -->
                <AppButton
                  v-if="hasTalk(i)"
                  kind="small"
                  class="shrink-0"
                  :aria-label="m.comments.open(i.title, talk(i.id).count, talk(i.id).isNew)"
                  data-testid="vault-item-comments"
                  @click="openComments(i)"
                >
                  <AppIcon name="comment" size="size-4" />
                  <span>{{ talk(i.id).count || m.comments.add }}</span>
                  <span v-if="talk(i.id).isNew" class="rounded-full bg-accent px-2 text-xs font-semibold text-accent-ink">{{ m.comments.new }}</span>
                </AppButton>
                <p v-if="addedBySomeoneElse(i, me)" class="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted" data-testid="vault-added-by">
                  <span class="min-w-0 text-right [overflow-wrap:anywhere]">{{ m.addedBy(people.nameOf(i.added_by)) }}</span>
                  <UserAvatar :url="people.pictureOf(i.added_by)" />
                </p>
              </div>
            </div>
            <RowDelete class="-my-1 -mr-1" :label="m.deleteItem(i.title)" @click="askDelete(i)" />
          </li>
        </template>
      </ul>
      <div v-if="checked.length" class="flex flex-wrap gap-2">
        <!-- SPEC §5 The Vault, Hide checked items: a look at them, until I leave the bucket. -->
        <AppButton v-if="hidesChecked" kind="small" data-testid="show-checked" @click="peeking = !peeking">
          {{ peeking ? m.hideChecked : m.showChecked(checked.length) }}
        </AppButton>
        <AppButton v-if="!hiding" kind="small" @click="clearChecked">{{ m.clearChecked }}</AppButton>
      </div>
      <!-- SPEC §2 Undo in place: Clear checked leaves its Undo where the button was. -->
      <UndoLine v-for="l in undoable.ownLines(bucket.id)" :key="l.key" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
    </template>

    <VaultItemEditor :item="editing" :buckets="buckets" :talk="editing && hasTalk(editing) ? talk(editing.id) : null" @save="saveItem" @delete="deleteItem" @close="closeEditor" />
    <VaultComments :item="commenting" :linked="linkedComment" @close="commenting = null" />
    <BucketEditor
      :bucket="editingBucket"
      :item-count="editingBucket ? countIn(editingBucket) : 0"
      :members="editingBucket ? membersOf(shares, editingBucket.id) : []"
      @save="saveBucket"
      @delete="deleteBucket"
      @close="editingBucket = null"
    />
    <!-- Someone else's bucket: only Leave (SPEC §5 Shared Vaults). -->
    <ConfirmDialog
      ref="memberDialog"
      :heading="m.memberSettings.heading"
      :body="bucket ? m.memberSettings.about(people.ownerName(bucket.id)) : ''"
      :confirm-label="m.memberSettings.leave"
      :keep-label="m.memberSettings.close"
      @confirm="leave"
    >
      <DefaultBucketCheck v-if="bucket" class="mt-4" :model-value="!!bucket.is_default" @update:model-value="(on) => brain.setDefaultBucket(on ? bucket!.id : null)" />
      <!-- SPEC §5 Bucket tags: my tags on someone else's bucket are mine alone, saved as I change them. -->
      <TagInput v-if="bucket" class="mt-4" :model-value="memberTags.names.value" @update:model-value="(names) => saveMemberTags(names)" />
    </ConfirmDialog>
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 The Vault: my buckets; inside one, its items with a quick add box, check-off, ratings and links.
import AppPage from '@/components/AppPage.vue'
import TextInput from '@/components/TextInput.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { useRows } from '@/sync/useRows'
import AppIcon from '@/components/AppIcon.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VaultItemEditor from '@/vault/components/VaultItemEditor.vue'
import VaultComments from '@/vault/components/VaultComments.vue'
import { unseenAlerts } from '@/vault/comments'
import { useAlerts } from '@/notifications/useAlerts'
import BucketEditor from '@/vault/components/BucketEditor.vue'
import DefaultBucketCheck from '@/vault/components/DefaultBucketCheck.vue'
import { useBrainStore } from '@/stores/brain'
import { bucketSorts, checkedItems, findInBucket, FIND_IN_BUCKET_FROM, itemsInBucket, linkLabel, linkTarget, type BucketSort } from '@/vault/rules'
import { messages } from '@/messages'
import { useTwoColumns } from '@/ui/pageWidth'
import type { VaultBucketRow, VaultItemRow } from '@/sync/types'
import { fieldLabel } from '@/ui/styles'
import ChoiceChips from '@/components/ChoiceChips.vue'
import ImportantStar from '@/components/ImportantStar.vue'
import { readKey, writeKey } from '@/ui/storage'
import { hidesDone } from '@/ui/hideDone'
import PageHeading from '@/components/PageHeading.vue'
import RowDelete from '@/components/RowDelete.vue'
import CheckCircle from '@/components/CheckCircle.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { addedBySomeoneElse, membersOf, ownsBucket, sharedWithMe, visibleBuckets } from '@/vault/sharing'
import { useVaultPeople } from '@/vault/useVaultPeople'
import { useCelebrateStore } from '@/stores/celebrate'
import UndoLine from '@/components/UndoLine.vue'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { plainText } from '@/journal/body'
import TagInput from '@/tags/components/TagInput.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import TagListBar from '@/tags/components/TagListBar.vue'
import TagSections from '@/tags/components/TagSections.vue'
import { useItemTags } from '@/tags/useItemTags'
import { useTagList } from '@/tags/useTagList'

const brain = useBrainStore()
const route = useRoute()
const router = useRouter()
const twoColumns = useTwoColumns()
const m = messages.vault

const me = computed(() => brain.userId ?? '')
const shares = useRows('vault_shares')
// Deleted star rows are kept: toggling a star brings my old row back rather than adding another (SPEC §5 Shared Vaults).
const stars = useRows('vault_stars', [], { includeDeleted: true })
const rawBuckets = useRows('vault_buckets')
// Mine and ones shared with me, each shared one with my own star (SPEC §5 Shared Vaults).
const buckets = computed(() => visibleBuckets(rawBuckets.value, shares.value, stars.value, me.value))
const items = useRows('vault_items')
const { choices: tagChoices, view: tagView, setView: setTagView, sections, folded, toggleFold } = useTagList('vault', 'vault_bucket', buckets, (b) => b.id)

const bucketId = computed(() => (typeof route.query.bucket === 'string' ? route.query.bucket : null))
const bucket = computed(() => buckets.value.find((b) => b.id === bucketId.value) ?? null)
const sortKey = (id: string) => `my-brain:vault-sort:${id}`
const sort = ref<BucketSort>('oldest')
const sortedNote = ref('')
const find = ref('')
// SPEC §5 The Vault, Hide checked items.
const hidesChecked = hidesDone('vault')
const peeking = ref(false)
const hiding = computed(() => hidesChecked && !peeking.value)
watch(
  bucketId,
  (id) => {
    const saved = id ? readKey(sortKey(id)) : null
    sort.value = saved === 'newest' || saved === 'az' || saved === 'rated' ? saved : 'oldest'
    find.value = ''
    peeking.value = false
    sortedNote.value = ''
  },
  { immediate: true },
)
function setSort(s: BucketSort) {
  sort.value = s
  sortedNote.value = m.sorted(m.sorts[s], bucketItems.value.length)
  if (bucketId.value) writeKey(sortKey(bucketId.value), s === 'oldest' ? null : s)
}
const sortOptions = computed(() => bucketSorts(bucketItems.value).map((value) => ({ value, label: m.sorts[value] })))
// Best rated left over from when an item had a rating falls back to the usual order, and the chips say so.
const shownSort = computed<BucketSort>(() =>
  sort.value !== 'rated' || items.value.some((i) => i.bucket_id === bucketId.value && !i.deleted_at && i.rating) ? sort.value : 'oldest',
)
const bucketItems = computed(() => (bucket.value ? itemsInBucket(items.value, bucket.value, shownSort.value) : []))
const checked = computed(() => (bucket.value ? checkedItems(items.value, bucket.value) : []))
const listedItems = computed(() => (hiding.value ? bucketItems.value.filter((i) => !checked.value.includes(i)) : bucketItems.value))
const shownItems = computed(() => (bucketItems.value.length >= FIND_IN_BUCKET_FROM ? findInBucket(listedItems.value, find.value) : listedItems.value))
const countIn = (b: VaultBucketRow) => items.value.filter((i) => i.bucket_id === b.id).length

function openBucket(b: VaultBucketRow) {
  void router.push({ query: { bucket: b.id } })
}

// ---------- Buckets ----------
const celebrate = useCelebrateStore()
const people = useVaultPeople()
onMounted(() => void people.load())
watch(() => brain.online, (on) => on && void people.load())
watch(() => shares.value.length, () => void people.load())
/** "Shared by Alice" on a bucket shared with me; "Shared with 2 people" on mine. */
function sharingLine(b: VaultBucketRow) {
  if (!ownsBucket(b, me.value)) return sharedWithMe(shares.value, me.value).has(b.id) ? m.sharedBy(people.ownerName(b.id)) : ''
  const n = membersOf(shares.value, b.id).length
  return n ? m.sharedWithCount(n) : ''
}
// My star: on my own bucket it's the bucket's; on a shared one it's mine alone (SPEC §5 Shared Vaults).
const toggleStar = (b: VaultBucketRow) => brain.toggleStar(b.id)
const memberDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const memberTags = useItemTags('vault_bucket', computed(() => (bucket.value && !ownsBucket(bucket.value, me.value) ? bucket.value.id : null)))
async function saveMemberTags(names: string[]) {
  const b = bucket.value
  memberTags.names.value = names
  if (b) await brain.saveBucketTags(b.id, names)
}
function openSettings(b: VaultBucketRow) {
  if (ownsBucket(b, me.value)) editingBucket.value = b
  else memberDialog.value?.open()
}
async function leave() {
  const b = bucket.value
  memberDialog.value?.close()
  if (!b) return
  try {
    await brain.leaveBucket(b.id)
    await router.push({ query: {} })
    celebrate.say(m.left(b.name))
  } catch {
    celebrate.say(m.leaveFailed)
  }
}
const newBucketName = ref('')
async function createBucket() {
  const name = newBucketName.value.trim()
  if (!name) return
  await brain.createBucket(name)
  newBucketName.value = ''
}
const editingBucket = ref<VaultBucketRow | null>(null)
async function saveBucket(b: VaultBucketRow, tags: string[]) {
  // Only one default: ticking it here moves it from wherever it was, without asking (SPEC §5 Default bucket).
  await brain.saveBucket(b, tags)
  editingBucket.value = null
}
async function deleteBucket(b: VaultBucketRow) {
  await brain.deleteBucket(b.id)
  editingBucket.value = null
  await router.push({ query: {} })
}

// ---------- Items ----------
const newItem = ref('')
async function addItem() {
  const title = newItem.value
  if (!bucket.value || !title.trim()) return
  // Clear first, so the next item can be typed straight away without being lost.
  newItem.value = ''
  await brain.addVaultItem(bucket.value.id, { title })
}
const editing = ref<VaultItemRow | null>(null)
// Opened from a link (search): open the item, staying in its bucket.
useOpenLinked('vault_item', items, (i, query) => {
  // An alert's link names a comment: its item's comments open, not its editor.
  if (typeof query.comment === 'string') return openComments(i, query.comment)
  if (!editing.value) editing.value = i
}, (query) => ({ bucket: query.bucket }))
async function closeEditor() {
  editing.value = null
  if (route.query.item) await router.replace({ query: { bucket: bucketId.value ?? undefined } })
}
async function saveItem(i: VaultItemRow) {
  await brain.saveVaultItem(i)
  await closeEditor()
}
// ---------- Comments (SPEC §5 The Vault, Comments) ----------
const isShared = computed(() => !!bucket.value && (!ownsBucket(bucket.value, me.value) || membersOf(shares.value, bucket.value.id).length > 0))
const comments = useRows('vault_comments')
const { alerts } = useAlerts()
const talks = computed(() => {
  const unseen = new Set(unseenAlerts(alerts.value, comments.value).map((n) => n.item_id))
  const byItem = new Map<string, { count: number; isNew: boolean }>()
  for (const c of comments.value) {
    const t = byItem.get(c.item_id)
    byItem.set(c.item_id, { count: (t?.count ?? 0) + 1, isNew: !!t?.isNew || unseen.has(c.id) })
  }
  return byItem
})
const talk = (itemId: string) => talks.value.get(itemId) ?? { count: 0, isNew: false }
const hasTalk = (i: VaultItemRow) => isShared.value || talk(i.id).count > 0
const commenting = ref<VaultItemRow | null>(null)
const linkedComment = ref<string | null>(null)
function openComments(i: VaultItemRow, comment: string | null = null) {
  linkedComment.value = comment
  commenting.value = i
}

// One item, or the checked ones, go straight away with Undo in place (SPEC §2); each bucket keeps its own lines.
const undoable = useUndoInPlace()
const placeOf = (i: VaultItemRow) => ({ row: { id: i.id, in: shownItems.value }, list: bucket.value?.id })
async function deleteItem(i: VaultItemRow) {
  const place = placeOf(i)
  const putBack = await brain.deleteVaultItem(i.id)
  await closeEditor()
  undoable.offer(messages.undo.deleted(i.title), putBack, place)
}
async function askDelete(i: VaultItemRow) {
  const place = placeOf(i)
  undoable.offer(messages.undo.deleted(i.title), await brain.deleteVaultItem(i.id), place)
}
/** Checked off while checked items are hidden, it leaves the list at once, so its Undo stands there. */
async function toggleItem(i: VaultItemRow) {
  const place = hiding.value && !i.checked ? placeOf(i) : null
  await brain.toggleVaultItem(i.id)
  if (place) undoable.offer(messages.undo.checkedOff(i.title), () => brain.toggleVaultItem(i.id), place)
}
async function clearChecked() {
  if (!bucket.value) return
  const list = bucket.value.id
  const cleared = await brain.clearChecked(list)
  undoable.offer(messages.undo.clearedChecked(cleared.count), cleared.undo, { list })
}

</script>
