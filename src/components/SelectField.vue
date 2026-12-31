<template>
  <select ref="el" v-model="model" :class="[fieldLooks[surface], 'disabled:opacity-50']"><slot /></select>
</template>

<script setup lang="ts" generic="T">
// SPEC §2 Every field is one field, §5 Forms Choices: the one dropdown, for lists longer than ChoiceChips takes.
// Its options come in the slot; `v-model.number` gives numbers back.
import { ref } from 'vue'
import { fieldLooks, type FieldSurface } from '@/ui/styles'

withDefaults(defineProps<{ surface?: FieldSurface }>(), { surface: 'card' })
const [model, modifiers] = defineModel<T, 'number'>({
  set: (value) => (modifiers.number && typeof value === 'string' && value !== '' ? (Number(value) as T) : value),
})
const el = ref<HTMLSelectElement | null>(null)
defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), el })
</script>
