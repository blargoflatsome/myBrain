<template>
  <!-- SPEC §5 Tips in the footer: Did you know?, the tip, then Next tip, each on its own line, 20px above the credit. -->
  <div v-if="tip" class="mx-auto flex max-w-xl flex-col items-center gap-1 pb-5 text-sm text-muted" data-testid="footer-tip">
    <p class="font-semibold">{{ m.tipLabel }}</p>
    <p class="text-balance">
      {{ tip.text }}
      <RouterLink v-if="tip.help" :to="`/help#${tip.help}`" class="inline-flex min-h-6 items-center underline underline-offset-4">{{ m.moreInHelp }}</RouterLink>
    </p>
    <button type="button" class="inline-flex min-h-6 items-center underline underline-offset-4" data-testid="footer-next-tip" @click="next">{{ m.nextTip }}</button>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Tips in the footer: one short tip on each page I open, with More in Help and Next tip. It never changes
// while I'm on a page (SPEC §2 nothing moves on its own), and tips can't be turned off (user).
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { messages } from '@/messages'
import { nextTip, type TipState } from '@/help/tips'
import { readJson, writeJson } from '@/ui/storage'

const m = messages.footer
const KEY = 'my-brain:tips'
const route = useRoute()
const shown = ref(-1)
const tip = computed(() => m.tips[shown.value] ?? null)

function next() {
  const saved = readJson<TipState>(KEY)
  const { tip: i, state } = nextTip(m.tips.length, saved && Array.isArray(saved.seen) ? saved : { seen: [], last: null })
  shown.value = i
  writeJson(KEY, state)
}
watch(() => route.path, next, { immediate: true })
</script>
