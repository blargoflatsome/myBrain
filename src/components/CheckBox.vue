<template>
  <input ref="el" v-model="model" type="checkbox" :value="value" :class="tone === 'warning' ? checkboxWarning : checkbox">
</template>

<script setup lang="ts" generic="T">
// SPEC §2 Every control is one control: the one checkbox, ticked in the accent colour (orange where ticking it affects
// other people). v-model is a boolean, or a list that `value` is added to and taken from.
import { ref } from 'vue'
import { checkbox, checkboxWarning } from '@/ui/styles'

withDefaults(defineProps<{ value?: T; tone?: 'accent' | 'warning' }>(), { value: undefined, tone: 'accent' })
const model = defineModel<boolean | T[]>()
const el = ref<HTMLInputElement | null>(null)
defineExpose({ focus: (options?: FocusOptions) => el.value?.focus(options), el })
</script>
