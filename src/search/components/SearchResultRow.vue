<template>
  <AppButton kind="bare" class="flex flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left hover:bg-surface" data-testid="search-result" @click="emit('open')">
    <span class="flex w-full items-baseline justify-between gap-2">
      <span class="min-w-0 font-medium [overflow-wrap:anywhere]">
        <template v-if="doc.important && star"><AppIcon name="star" class="mr-1 text-star" /><span class="sr-only">{{ messages.important.hint }}: </span></template>{{ title }}
      </span>
      <span class="shrink-0 text-xs text-muted">{{ context }}</span>
    </span>
    <span v-if="doc.blocked" class="text-xs text-muted" data-testid="search-result-blocked">{{ messages.tasks.blocked.badge }}</span>
    <span v-if="doc.steps" class="text-xs text-muted" data-testid="search-result-steps"><AppIcon name="checklist" class="mr-1" />{{ messages.tasks.steps.count(doc.steps.done, doc.steps.total) }}</span>
    <span v-if="piece" class="line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">{{ piece }}</span>
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §5 Global search and tags: one result: its title (a star when it's Important), where it lives or its day, and
// the words around what I typed.
import AppButton from '@/components/AppButton.vue'
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { messages } from '@/messages'
import { snippet, type SearchDoc } from '@/search/search'
import { dayLabel, shortDayWithYear } from '@/ui/dates'

// The Important widget hides the star: everything in it is Important already.
const props = withDefaults(defineProps<{ doc: SearchDoc; query: string; star?: boolean }>(), { star: true })
const emit = defineEmits<{ open: [] }>()

const title = computed(() => (props.doc.type === 'journal_entry' ? shortDayWithYear(props.doc.title) : props.doc.title))
const context = computed(() => {
  const d = props.doc
  if (d.bucket) return messages.search.bucket
  if (d.type === 'vault_item') return d.context ?? ''
  if ((d.type === 'task' || d.type === 'event') && d.date) return dayLabel(d.date)
  return ''
})
// A journal day with nothing searched for (the Important widget) shows just its date, never its words.
const piece = computed(() => (props.doc.type === 'journal_entry' && !props.query.trim() ? '' : snippet(props.doc, props.query)))
</script>
