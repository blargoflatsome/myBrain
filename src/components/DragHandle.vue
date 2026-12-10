<template>
  <AppButton
    kind="bare"
    class="drag-handle flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-xl text-muted select-none [-webkit-user-select:none] hover:bg-line/40 focus-visible:bg-line/40 active:cursor-grabbing"
  >
    <span aria-hidden="true">⠿</span>
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 Sort by dragging: the one ⠿ handle. Its parent gives the aria-label, data-handle, aria-expanded and the
// pointer, key and tap handlers (useDragSort).
import AppButton from '@/components/AppButton.vue'
</script>
