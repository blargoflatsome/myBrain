<template>
  <main :class="['mx-auto flex w-full flex-col gap-6 px-5 pt-8 pb-28 md:px-8', widths[width]]"><slot /></main>
</template>

<script setup lang="ts">
// SPEC §2 Every control is one control: the one page column (width, padding, room under it for the phone tab bar and
// the Capture button), so pages line up.
const widths = { narrow: 'max-w-md', normal: 'max-w-xl', wide: 'max-w-3xl', full: 'max-w-5xl' } as const
withDefaults(defineProps<{ width?: keyof typeof widths }>(), { width: 'normal' })
</script>
