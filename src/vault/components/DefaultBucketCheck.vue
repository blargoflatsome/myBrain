<template>
  <label class="flex items-center justify-between gap-4">
    <span>
      <span class="font-medium">{{ m.isDefault }}</span>
      <span class="block text-xs text-muted">{{ m.isDefaultHint }}</span>
    </span>
    <CheckBox v-model="on" data-testid="bucket-default-check" />
  </label>
</template>

<script setup lang="ts">
// SPEC §5 The Vault, Default bucket: the one checkbox, the same in my own bucket's settings and a shared one's.
import CheckBox from '@/components/CheckBox.vue'
import { messages } from '@/messages'

const on = defineModel<boolean>({ required: true })
const m = messages.vault.bucketEditor
</script>
