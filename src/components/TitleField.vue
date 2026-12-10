<template>
  <div class="flex flex-col gap-1">
    <label :for="id" class="pb-2 text-sm text-muted">{{ label }}</label>
    <div class="flex items-center gap-2">
      <!-- Anything that belongs at the title's left, like the Important star (SPEC §2). -->
      <slot />
      <TextInput :id="id" v-field-error="error" :value="modelValue" maxlength="500" required @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    </div>
    <FieldError :of="error" />
    <!-- SPEC §5 #tags as I write: only on items that take tags. -->
    <HashTagHints v-if="hashtags" :text="modelValue" @pick="emit('update:modelValue', $event)" />
  </div>
</template>

<script setup lang="ts">
// wiki my-brain-ui, Forms: an editor's title box, the same in every editor. Its editor refuses an empty title through
// `error` (SPEC §5 Forms, When a save is refused).
import TextInput from '@/components/TextInput.vue'
import FieldError from '@/components/FieldError.vue'
import HashTagHints from '@/tags/components/HashTagHints.vue'
import { vFieldError, type FieldError as FieldErrorState } from '@/composables/useFieldError'
import { useId } from 'vue'

defineProps<{ label: string; modelValue: string; error: FieldErrorState; hashtags?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const id = useId()
</script>
