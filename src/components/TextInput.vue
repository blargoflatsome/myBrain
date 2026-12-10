<template>
  <input ref="el" :value="model" :class="fieldLooks[surface]" @input="model = ($event.target as HTMLInputElement).value as T">
</template>

<script setup lang="ts" generic="T extends string | number | null | undefined">
// SPEC §2 Every control is one control: the one text box, so every box looks and sizes the same. The input is the
// root, so a label's `for`, `v-field-error` and any attribute land on it.
import { ref } from 'vue'
import { fieldLooks, type FieldSurface } from '@/ui/styles'

withDefaults(defineProps<{ surface?: FieldSurface }>(), { surface: 'card' })
const [model, modifiers] = defineModel<T, 'number' | 'trim'>({
  set: (value) => {
    if (typeof value !== 'string') return value
    if (modifiers.number && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value) as T
    return (modifiers.trim ? value.trim() : value) as T
  },
})
const el = ref<HTMLInputElement | null>(null)
defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), select: () => el.value?.select(), el })
</script>
