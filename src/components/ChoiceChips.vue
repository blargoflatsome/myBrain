<template>
  <fieldset class="flex flex-col gap-2" :data-testid="testId">
    <legend :class="labelHidden ? 'sr-only' : 'mb-1 pb-2 text-sm text-muted'">{{ label }}</legend>
    <div :class="wide ? 'flex gap-2' : 'flex flex-wrap gap-2 lg:gap-4'">
      <AppButton
        v-for="o in options"
        :key="String(o.value)"
        kind="bare"
        :class="wide ? choice(modelValue === o.value) : chip(modelValue === o.value)"
        :aria-pressed="modelValue === o.value"
        @click="emit('update:modelValue', o.value)"
      >
        <slot name="option" :option="o">{{ o.label }}</slot>
      </AppButton>
      <slot />
    </div>
  </fieldset>
</template>

<script setup lang="ts" generic="T extends string | number">
// wiki my-brain-ui, Forms: every short fixed choice (up to 10 options) is one row of chips, the chosen one tinted
// with a check mark. Capture, the editors and Orphans all use this; nothing draws its own chips. `wide`: two or three
// answers sharing the row (Yes / Maybe / No), tinted with no check mark. `labelHidden`: where the chips say it all
// and height is short, the label is only read out.
import AppButton from '@/components/AppButton.vue'
import { chip, choice } from '@/ui/styles'

defineProps<{ label: string; options: readonly { value: T; label: string }[]; modelValue: T | null; testId?: string; wide?: boolean; labelHidden?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
</script>
