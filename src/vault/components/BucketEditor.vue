<template>
  <EditorDialog
    :open="!!bucket"
    :heading="m.bucketEditor.heading"
    :save-label="m.bucketEditor.save"
    :close-label="m.bucketEditor.close"
    :delete-label="m.bucketEditor.delete"
    box-class="m-auto max-h-(--window-fit) w-[min(100%-2rem,28rem)] rounded-2xl border border-line bg-surface p-0 text-ink backdrop:bg-black/40"
    @save="save"
    @delete="confirmDialog?.open()"
    @close="emit('close')"
  >
    <label :class="fieldLabel">
      <span class="pb-2">{{ m.bucketEditor.name }}</span>
      <TextInput v-model="name" v-field-error="nameError" maxlength="200" required />
    </label>
    <FieldError :of="nameError" />
    <label class="flex items-center justify-between gap-4">
      <span>
        <span class="font-medium">{{ m.bucketEditor.checkable }}</span>
        <span class="block text-xs text-muted">{{ m.bucketEditor.checkableHint }}</span>
      </span>
      <CheckBox v-model="checkable" />
    </label>
    <DefaultBucketCheck v-model="isDefault" />
    <TagInput v-model="tags.names.value" />
    <fieldset class="flex flex-col gap-3">
      <legend class="pb-2 font-medium">{{ m.bucketEditor.sharing }}</legend>
      <label class="flex items-center justify-between gap-4">
        <span>
          <span class="font-medium">{{ m.bucketEditor.onProfile }}</span>
          <span class="block text-xs text-muted">{{ m.bucketEditor.onProfileHint }}</span>
        </span>
        <CheckBox v-model="onProfile" data-testid="bucket-on-profile" />
      </label>
      <BucketSharing :bucket="bucket!" :members="members" />
    </fieldset>
  </EditorDialog>

  <ConfirmDialog
    ref="confirmDialog"
    :heading="m.confirmBucketDelete.heading"
    :body="members.length ? m.confirmBucketDelete.bodyShared(bucket?.name ?? '', members.length) : m.confirmBucketDelete.body(bucket?.name ?? '', itemCount)"
    :confirm-label="m.confirmBucketDelete.confirm"
    :keep-label="m.confirmBucketDelete.keep"
    @confirm="confirmDelete"
  />
</template>

<script setup lang="ts">
// SPEC §5 The Vault: rename a bucket, choose whether its items can be checked off, make it my default bucket, show it
// on my profile (Shared Vaults), tag it (Bucket tags), or delete it (with its items).
import TextInput from '@/components/TextInput.vue'
import CheckBox from '@/components/CheckBox.vue'
import EditorDialog from '@/components/EditorDialog.vue'
import FieldError from '@/components/FieldError.vue'
import { useFieldError, vFieldError } from '@/composables/useFieldError'
import { computed, ref, watch } from 'vue'
import { messages } from '@/messages'
import type { VaultBucketRow, VaultShareRow } from '@/sync/types'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import BucketSharing from '@/vault/components/BucketSharing.vue'
import DefaultBucketCheck from '@/vault/components/DefaultBucketCheck.vue'
import { fieldLabel } from '@/ui/styles'
import TagInput from '@/tags/components/TagInput.vue'
import { useItemTags } from '@/tags/useItemTags'

const props = withDefaults(defineProps<{ bucket: VaultBucketRow | null; itemCount: number; members?: VaultShareRow[] }>(), { members: () => [] })
const emit = defineEmits<{ save: [VaultBucketRow, string[]]; delete: [VaultBucketRow]; close: [] }>()
const m = messages.vault

const confirmDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const name = ref('')
// SPEC §5 Forms: an empty name is refused, beside the name box.
const nameError = useFieldError()
const checkable = ref(false)
const onProfile = ref(false)
const isDefault = ref(false)
// SPEC §5 Bucket tags: my own tags on the bucket.
const tags = useItemTags('vault_bucket', computed(() => props.bucket?.id))

watch(
  () => props.bucket,
  (b) => {
    if (!b) return
    name.value = b.name
    nameError.clear()
    checkable.value = !!b.checkable
    onProfile.value = !!b.on_profile
    isDefault.value = !!b.is_default
  },
)

function save() {
  if (!props.bucket) return
  if (!name.value.trim()) return nameError.refuse(messages.forms.nameNeeded)
  emit('save', { ...props.bucket, name: name.value.trim(), checkable: checkable.value, on_profile: onProfile.value, is_default: isDefault.value }, tags.names.value)
}
function confirmDelete() {
  if (props.bucket) emit('delete', props.bucket)
  confirmDialog.value?.close()
}
</script>
