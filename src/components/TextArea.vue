<template>
  <textarea ref="el" :value="model" :class="[fieldLooks[surface], 'py-2', grow ? GROWS[grow] : '']" @input="model = ($event.target as HTMLTextAreaElement).value" />
</template>

<script setup lang="ts">
// SPEC §2 Every field is one field: the one longer text box (messages, cheers, a Later thought). The textarea is
// the root, so a label's `for`, `v-field-error` and any attribute land on it.
import { ref } from 'vue'
import { fieldLooks, type FieldSurface } from '@/ui/styles'

withDefaults(defineProps<{ surface?: FieldSurface; /** Grows as I type: a few lines, or one line in a chat. */ grow?: keyof typeof GROWS }>(), { surface: 'card', grow: undefined })
const GROWS = { box: 'min-h-24 [field-sizing:content]', line: 'max-h-32 resize-none [field-sizing:content]' } as const
const model = defineModel<string>()
const el = ref<HTMLTextAreaElement | null>(null)
defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), el })
</script>
