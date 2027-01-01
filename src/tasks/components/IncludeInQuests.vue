<template>
  <label class="flex items-start gap-3" data-testid="task-include-in-quests">
    <CheckBox v-model="on" class="mt-1" />
    <span>
      <span class="font-medium">{{ m.includeInQuests }}</span>
      <span class="block text-sm text-muted">{{ m.includeInQuestsHint }}</span>
    </span>
  </label>
</template>

<script setup lang="ts">
// SPEC §5 Random Quest, Tasks in the draw: off unless ticked.
import CheckBox from '@/components/CheckBox.vue'
import { messages } from '@/messages'

const on = defineModel<boolean>({ required: true })
const m = messages.capture
</script>
