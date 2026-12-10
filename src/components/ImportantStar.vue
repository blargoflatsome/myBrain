<template>
  <AppButton
    kind="bare"
    class="flex size-11 shrink-0 items-center justify-center rounded-xl"
    :class="on ? 'text-star' : 'text-muted'"
    :aria-pressed="on"
    :aria-label="messages.important.label(of)"
    :title="messages.important.hint"
    :data-testid="testId"
    @click="emit('update:on', !on)"
  >
    <AppIcon name="star" :filled="on" size="size-6" />
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 The Important star: one outline star at the top left of a Vault item or journal day that fills in when
// pressed. A toggle button (aria-pressed), so a press undoes itself and needs no Undo line.
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { messages } from '@/messages'

withDefaults(defineProps<{ on: boolean; of: string; testId?: string }>(), { testId: 'important-star' })
const emit = defineEmits<{ 'update:on': [on: boolean] }>()
</script>
