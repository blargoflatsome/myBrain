<template>
  <div v-if="matches.length" class="flex flex-wrap gap-1.5" role="group" :aria-label="messages.search.tagSuggestions" data-testid="hashtag-hints">
    <AppButton v-for="t in matches" :key="t.id" kind="bare" :class="hint" @click="pick(t.name)">#{{ t.name }}</AppButton>
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Global search and tags, #tags as I write: while a #word is being typed at the end of a title, my tags that
// start with it are offered; picking one finishes the word. Saving turns it into a tag.
import AppButton from '@/components/AppButton.vue'
import { computed } from 'vue'
import { useRows } from '@/sync/useRows'
import { messages } from '@/messages'
import { fold, typingTag } from '@/search/search'

const props = defineProps<{ text: string }>()
const emit = defineEmits<{ pick: [text: string] }>()
const tags = useRows('tags')
const hint = 'min-h-9 shrink-0 rounded-full border border-line px-3 text-sm text-ink'

const matches = computed(() => {
  const typed = typingTag(props.text)
  if (typed === null) return []
  const word = fold(typed)
  return [...tags.value]
    .filter((t) => fold(t.name).startsWith(word) && fold(t.name) !== word && !/\s/.test(t.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 6)
})
function pick(name: string) {
  emit('pick', `${props.text.replace(/#[^\s#]*$/, `#${name}`)} `)
}
</script>
