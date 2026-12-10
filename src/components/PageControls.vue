<template>
  <nav v-if="pageCount > 1" class="flex items-center justify-between gap-3" :aria-label="label" data-testid="page-controls">
    <AppButton kind="row" :disabled="page <= 1" @click="go(page - 1)">
      <span aria-hidden="true">‹</span> {{ m.previous }}
    </AppButton>
    <span class="text-sm text-muted tabular-nums" aria-live="polite" data-testid="page-position">{{ m.position(page, pageCount) }}</span>
    <AppButton kind="row" :disabled="page >= pageCount" @click="go(page + 1)">
      {{ m.next }} <span aria-hidden="true">›</span>
    </AppButton>
  </nav>
</template>

<script setup lang="ts">
// SPEC §2 Long lists come in pages: Previous, "Page 2 of 5", Next. Use with usePagination().
import AppButton from '@/components/AppButton.vue'
import { messages } from '@/messages'

const props = defineProps<{ page: number; pageCount: number; label: string }>()
const emit = defineEmits<{ 'update:page': [page: number] }>()
const m = messages.pages

function go(to: number) {
  emit('update:page', Math.min(props.pageCount, Math.max(1, to)))
}
</script>
