<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div class="min-w-0"><slot /></div>
      <button
        v-if="choices.tags.length"
        ref="button"
        type="button"
        class="ml-auto"
        :class="rowToggle(open || count > 0)"
        :aria-expanded="open"
        :aria-controls="panelId"
        data-testid="tag-view"
        @click="open = !open"
      >
        <AppIcon name="tag" />{{ count ? m.buttonOn(count) : m.button }}
      </button>
    </div>
    <!-- SPEC §2 Folded away, never out of sight: each choice that's on shows here and comes off with one tap. -->
    <div v-if="count" class="flex flex-wrap items-center gap-2" data-testid="tag-view-chips">
      <button v-for="c in onChips" :key="c.key" type="button" class="flex items-center gap-1" :class="filterChip(true)" :aria-label="m.remove(c.label)" @click="takeOff(c.remove)">
        {{ c.label }}<AppIcon name="close" />
      </button>
      <button type="button" class="min-h-11 px-2 text-sm text-muted underline underline-offset-4" @click="takeOff(() => emit('update:view', emptyTagView()))">{{ m.clear }}</button>
    </div>
    <div v-if="open && choices.tags.length" :id="panelId" class="flex flex-col gap-4 rounded-2xl border border-line p-3" data-testid="tag-view-panel">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 pb-1 text-sm text-muted">{{ m.showOnly }}</legend>
        <div class="flex flex-wrap gap-2">
          <button v-for="o in options" :key="o.id" type="button" :class="filterChip(view.only.includes(o.id))" :aria-pressed="view.only.includes(o.id)" @click="toggleOnly(o.id)">
            {{ o.label }}
          </button>
        </div>
      </fieldset>
      <!-- Group by tag at the left like every checkbox (Account settings), Done at the right of the same line. -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <label class="flex min-h-11 items-center gap-3">
          <input type="checkbox" :class="checkbox" :checked="view.grouped" data-testid="tag-view-group" @change="setGrouped(($event.target as HTMLInputElement).checked)">
          <span>{{ m.groupByTag }}</span>
        </label>
        <AppButton kind="small" class="ml-auto" @click="close">{{ m.done }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// SPEC §2 Tags on every list: one Tags button at the right of a list's heading (the slot), opening Show only and
// Group by tag; what's on stays in view as chips. Every list that carries tags uses this, so they all look alike.
import AppButton from '@/components/AppButton.vue'
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { checkbox, filterChip, rowToggle } from '@/ui/styles'
import { emptyTagView, NO_TAG, tagViewCount, type TagView } from '@/tags/listView'
import { messages } from '@/messages'
import type { TagRow } from '@/sync/types'

const props = defineProps<{ choices: { tags: TagRow[]; noTag: boolean }; view: TagView }>()
const emit = defineEmits<{ 'update:view': [view: TagView] }>()
const m = messages.tagView

const open = ref(false)
const panelId = useId()
const button = useTemplateRef<HTMLButtonElement>('button')
const count = computed(() => tagViewCount(props.view))
const label = (id: string) => (id === NO_TAG ? m.noTag : `#${props.choices.tags.find((t) => t.id === id)?.name ?? ''}`)
const options = computed(() => [...props.choices.tags.map((t) => ({ id: t.id, label: `#${t.name}` })), ...(props.choices.noTag ? [{ id: NO_TAG, label: m.noTag }] : [])])
const onChips = computed(() => [
  ...props.view.only.map((id) => ({ key: id, label: label(id), remove: () => toggleOnly(id) })),
  ...(props.view.grouped ? [{ key: 'grouped', label: m.grouped, remove: () => setGrouped(false) }] : []),
])

function toggleOnly(id: string) {
  const only = props.view.only.includes(id) ? props.view.only.filter((x) => x !== id) : [...props.view.only, id]
  emit('update:view', { ...props.view, only })
}
function setGrouped(grouped: boolean) {
  emit('update:view', { ...props.view, grouped })
}
/** A chip or Clear takes itself away when tapped, so focus goes back to the Tags button instead of the page. */
function takeOff(change: () => void) {
  change()
  void nextTick(() => button.value?.focus())
}
function close() {
  open.value = false
  button.value?.focus()
}
</script>
