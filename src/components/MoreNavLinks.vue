<template>
  <ul :class="inSheet ? 'flex flex-col gap-1' : 'flex flex-col gap-1 pl-2'">
    <li v-for="item in MORE_NAV" :key="item.to">
      <RouterLink
        :to="item.to"
        :class="['flex min-h-12 items-center gap-3 rounded-xl px-3 text-base', inSheet ? 'hover:bg-bg' : 'text-muted hover:bg-surface']"
        :exact-active-class="inSheet ? 'bg-bg font-semibold' : '!bg-surface !text-ink font-semibold'"
        @click="emit('go')"
      >
        <AppIcon :name="item.icon" size="size-5" /><span class="flex-1">{{ item.label }}</span>
        <span v-if="item.to === '/orphans' && inboxCount" class="rounded-full bg-accent px-2 text-xs text-accent-ink" data-testid="inbox-count">{{ inboxCount }}</span>
      </RouterLink>
    </li>
  </ul>
</template>

<script setup lang="ts">
// SPEC §2 Navigation: the More places, the same list in the side menu and the phone's More panel (`inSheet`).
import { RouterLink } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { MORE_NAV } from '@/ui/nav'

defineProps<{ inboxCount: number; inSheet?: boolean }>()
const emit = defineEmits<{ go: [] }>()
</script>
