<template>
  <AppDialog ref="dialog" size="confirm" role="alertdialog" :aria-label="heading" @close="emit('close')">
    <h2 class="text-lg font-semibold">{{ heading }}</h2>
    <p class="mt-2 text-muted">{{ body }}</p>
    <slot />
    <div class="mt-4 flex gap-2">
      <AppButton kind="danger" class="flex-1" @click="() => onConfirm?.()">{{ confirmLabel }}</AppButton>
      <AppButton kind="secondary" class="flex-1" @click="close">{{ keepLabel }}</AppButton>
    </div>
    <CloseX @click="dialog?.close()" />
  </AppDialog>
</template>

<script setup lang="ts">
// The "are you sure?" window shown before anything removes data (SPEC §2 Confirm before impact).
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import CloseX from '@/components/CloseX.vue'
import { ref } from 'vue'

// onConfirm is taken as a prop so a confirm that takes a moment shows its button's spinner (SPEC §2 Buttons).
const { onConfirm = undefined } = defineProps<{ heading: string; body: string; confirmLabel: string; keepLabel: string; onConfirm?: () => unknown }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
function open() {
  dialog.value?.showModal()
}
function close() {
  dialog.value?.close()
}
defineExpose({ open, close })
</script>
