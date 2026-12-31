<template>
  <main :class="['mx-auto flex w-full flex-col gap-6 px-5 pt-8 pb-28 md:px-8', widths[width], full && !column && width !== 'narrow' ? 'md:max-w-none' : '']"><slot /></main>
</template>

<script setup lang="ts">
// SPEC §2 Every page is one column: the one page column (width, padding, room under it for the phone tab bar and
// the Capture button), so pages line up.
import { usesFullWidth } from '@/ui/pageWidth'

const widths = { narrow: 'max-w-md', normal: 'max-w-xl', wide: 'max-w-3xl', full: 'max-w-5xl' } as const
withDefaults(defineProps<{ width?: keyof typeof widths; /** Keeps its column with the full width on: long lines of writing are hard to read. */ column?: boolean }>(), { width: 'normal', column: false })
// SPEC §5 Account page, Page width: on wide screens my pages can fill the space instead. Narrow ones never do.
const full = usesFullWidth()
</script>
