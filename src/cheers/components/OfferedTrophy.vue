<template>
  <section :class="card" :aria-label="trophy.name" data-testid="offered-trophy">
    <h2 class="flex items-center gap-2 font-semibold"><AppIcon name="trophy" size="size-5" class="text-done" /><span class="min-w-0 break-words">{{ trophy.name }}</span></h2>
    <p v-if="trophy.level" class="text-sm">{{ trophy.level }}</p>
    <p class="text-sm text-muted">{{ trophy.about }}</p>
  </section>
</template>

<script setup lang="ts">
// SPEC §5 Cheers, The offer: the trophy a "Share it in Cheers?" alert was for, above the I did it! box. Only I see it.
import AppIcon from '@/components/AppIcon.vue'
import type { EarnedLevel } from '@/trophies/board'
import { card } from '@/ui/styles'

defineProps<{ trophy: EarnedLevel }>()
</script>
