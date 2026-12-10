<template>
  <textarea ref="el" :value="model" :class="[fieldLooks[surface], surface === 'custom' ? '' : 'py-2']" @input="model = ($event.target as HTMLTextAreaElement).value" />
</template>

<script setup lang="ts">
// SPEC §2 Every control is one control: the one longer text box (messages, cheers, a Later thought). The textarea is
// the root, so a label's `for`, `v-field-error` and any attribute land on it.
import { ref } from 'vue'
import { fieldLooks, type FieldSurface } from '@/ui/styles'

withDefaults(defineProps<{ surface?: FieldSurface }>(), { surface: 'card' })
const model = defineModel<string>()
const el = ref<HTMLTextAreaElement | null>(null)
defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), el })
</script>
