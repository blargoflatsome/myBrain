<template>
  <AppButton
    :kind="tone === 'black' ? 'iconOnBlack' : 'icon'" class="absolute top-[calc(0.5rem+var(--window-top))] right-[calc(0.5rem+var(--window-right))] z-10"
    :aria-label="label ?? messages.windows.close"
    data-testid="close-x"
  >
    <span :class="tone === 'black' ? 'text-2xl' : 'text-xl'" aria-hidden="true">✕</span>
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 Windows: every window has a close ✕ in its top right corner. It sits last in the window's markup so the
// window's first field still gets focus when it opens; the click handler is the parent's (usually dialog.close()).
// In a full-screen window it sits below the phone's status bar (--window-top, style.css) and, sideways, beside its notch (--window-right).
import AppButton from '@/components/AppButton.vue'
import { messages } from '@/messages'
import type { DialogTone } from '@/ui/styles'

withDefaults(defineProps<{ label?: string; /** The window's tone: on black, bigger and with a ring, so it shows. */ tone?: DialogTone }>(), { label: undefined, tone: 'page' })
</script>
