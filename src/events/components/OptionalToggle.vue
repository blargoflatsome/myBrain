<template>
  <!-- SPEC §10 Scheduler: an optional person doesn't hold up a suggested time. -->
  <label class="flex min-h-9 items-center gap-1.5 text-xs text-muted">
    <CheckBox :model-value="modelValue" :aria-label="m.optionalLabel(name)" data-testid="optional-toggle" @update:model-value="emit('update:modelValue', $event === true)" />
    <span aria-hidden="true">{{ m.optional }}</span>
  </label>
</template>

<script setup lang="ts">
import CheckBox from '@/components/CheckBox.vue'
import { messages } from '@/messages'

defineProps<{ name: string; modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const m = messages.invites
</script>
