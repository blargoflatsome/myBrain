<template>
  <ul class="flex flex-col gap-1">
    <li v-for="t in topics" :key="t.id">
      <a
        :href="`#${t.id}`"
        class="flex min-h-11 items-center rounded-xl border-l-4 px-3 py-2 text-sm hover:bg-surface"
        :class="t.id === current ? 'border-accent bg-surface font-semibold text-ink' : 'border-transparent text-muted'"
        :aria-current="t.id === current ? 'location' : undefined"
        @click.prevent="emit('choose', t.id)"
      >{{ t.title }}</a>
    </li>
  </ul>
</template>

<script setup lang="ts">
// SPEC §5 Help: the list of topic links, used by the side menu on wide screens and the Topics window on narrow ones.
// The topic in view is marked by weight and a bar as well as colour, and for screen readers by aria-current (WCAG 1.4.1).
defineProps<{ topics: readonly { id: string; title: string }[]; current: string | null }>()
const emit = defineEmits<{ choose: [id: string] }>()
</script>
