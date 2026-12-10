<template>
  <template v-for="s in sections" :key="s.key">
    <slot v-if="s.tag === undefined" :section="s" />
    <section v-else class="flex flex-col gap-2" :data-testid="`tag-group-${s.key}`">
      <component :is="`h${level}`">
        <AppButton kind="bare" class="flex min-h-11 items-center gap-1.5 text-left font-semibold" :aria-expanded="!folded.includes(s.key)" @click="emit('fold', s.key)">
          <AppIcon :name="folded.includes(s.key) ? 'chevronDown' : 'chevronUp'" />{{ m.heading(s.tag ? `#${s.tag.name}` : m.noTag, s.items.length) }}
        </AppButton>
      </component>
      <!-- Folded, but still found by the browser's Find in page, which opens it (hidden="until-found"); browsers
           without it keep it hidden like any fold. The wrapper carries no display style, so the attribute works. -->
      <div :hidden="folded.includes(s.key) ? 'until-found' : false" @beforematch="emit('fold', s.key)">
        <slot :section="s" />
      </div>
    </section>
  </template>
</template>

<script setup lang="ts" generic="T">
// SPEC §2 Tags on every list: a list's sections. Ungrouped it's one plain section; grouped, each tag's section has a
// heading button with its count that folds it. The page draws the rows (the slot), so every list keeps its own rows.
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { messages } from '@/messages'
import type { TagSection } from '@/tags/listView'

withDefaults(defineProps<{ sections: TagSection<T>[]; folded: string[]; level?: 2 | 3 }>(), { level: 3 })
const emit = defineEmits<{ fold: [key: string] }>()
defineSlots<{ default(props: { section: TagSection<T> }): unknown }>()
const m = messages.tagView
</script>
