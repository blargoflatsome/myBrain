<template>
  <!-- SPEC §5 Forms: which bucket, as chips for up to 10 buckets and a dropdown beyond that, with New bucket last. -->
  <div class="flex flex-col gap-2" data-testid="bucket-choice">
    <ChoiceChips v-if="buckets.length <= BUCKET_CHIPS_MAX" :label="m.bucketLabel" :options="choices" :model-value="chosen" @update:model-value="pick" />
    <label v-else :class="fieldLabel">
      <span class="pb-2">{{ m.bucketLabel }}</span>
      <SelectField :surface="surface" :model-value="chosen" @update:model-value="pick(String($event))">
        <option v-for="o in choices" :key="o.value" :value="o.value">{{ o.label }}</option>
      </SelectField>
    </label>
    <TextInput
      v-if="newName !== null"
      :surface="surface"
      :value="newName"
      maxlength="200"
      :aria-label="m.newBucket"
      :placeholder="m.newBucket"
      @input="emit('update:newName', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Forms: the one bucket choice, used by Capture, the Vault item editor and Orphans. Choosing New bucket shows
// a name box; the caller makes the bucket when it saves (`brain.createBucket`).
import TextInput from '@/components/TextInput.vue'
import SelectField from '@/components/SelectField.vue'
import { computed } from 'vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import type { VaultBucketRow } from '@/sync/types'
import { BUCKET_CHIPS_MAX } from '@/vault/rules'
import { messages } from '@/messages'
import { fieldLabel, type FieldSurface } from '@/ui/styles'

const props = withDefaults(
  defineProps<{ buckets: VaultBucketRow[]; bucketId: string | null; newName: string | null; surface?: FieldSurface }>(),
  { surface: 'card' },
)
const emit = defineEmits<{ 'update:bucketId': [id: string]; 'update:newName': [name: string | null] }>()
const m = messages.capture
const NEW = '+new'

const choices = computed(() => [...props.buckets.map((b) => ({ value: b.id, label: b.name })), { value: NEW, label: `+ ${m.newBucket}` }])
const chosen = computed(() => (props.newName !== null ? NEW : props.bucketId))
function pick(value: string) {
  if (value === NEW) {
    emit('update:newName', props.newName ?? '')
    return
  }
  emit('update:newName', null)
  emit('update:bucketId', value)
}
</script>
