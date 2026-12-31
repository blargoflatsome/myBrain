<template>
  <AppButton
    kind="icon" class="absolute top-[calc(0.5rem+var(--window-top))] right-2 z-10"
    :aria-label="label ?? messages.windows.close"
    data-testid="close-x"
  >
    <span class="text-xl" aria-hidden="true">✕</span>
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 Windows: every window has a close ✕ in its top right corner. It sits last in the window's markup so the
// window's first field still gets focus when it opens; the click handler is the parent's (usually dialog.close()).
// In a full-screen window it sits below the phone's status bar (--window-top, style.css).
import AppButton from '@/components/AppButton.vue'
import { messages } from '@/messages'

defineProps<{ label?: string }>()
</script>
