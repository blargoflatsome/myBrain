<template>
  <AppButton kind="bare" :class="[filterChip(on || removable), 'inline-flex items-center gap-1']" :aria-pressed="removable || on === undefined ? undefined : on">
    <slot /><AppIcon v-if="removable" name="close" />
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 Every button-like control is one piece: the one filter chip (Quests, Search, Tags). With `on` it's a toggle; without,
// a suggestion to tap; `removable` is a filter that's on, showing its ✕ (give it an aria-label saying so).
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { filterChip } from '@/ui/styles'

withDefaults(defineProps<{ on?: boolean; removable?: boolean }>(), { on: undefined, removable: false })
</script>
