<template>
  <AppDialog
    ref="dialog" size="custom"
    class="m-auto max-h-[min(92dvh,var(--window-fit))] w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-line bg-bg p-5 text-ink backdrop:bg-black/60"
    :aria-label="heading"
  >
    <form class="flex flex-col gap-3" novalidate @submit.prevent="confirm">
      <h2 class="text-xl font-bold">{{ heading }}</h2>
      <slot />
      <label :class="fieldLabel">
        {{ typeLabel }}
        <TextInput v-model="typed" autocomplete="off" autocapitalize="characters" spellcheck="false" />
      </label>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <div class="flex flex-col gap-2 sm:flex-row">
        <AppButton
          :kind="tone === 'warning' ? 'warning' : 'danger'"
          type="submit"
          class="flex-1"
          :disabled="busy || !ready || !matches"
        >
          {{ confirmLabel }}
        </AppButton>
        <AppButton kind="secondary" class="flex-1" @click="close">{{ keepLabel }}</AppButton>
      </div>
    </form>
    <CloseX @click="close" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §2 Confirm before impact: the window that asks me to type a word (DELETE) before something that can't be
// undone, such as Delete my data (orange) and Delete My Account (red). What it removes goes in the slot.
import TextInput from '@/components/TextInput.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import CloseX from '@/components/CloseX.vue'
import { computed, ref } from 'vue'
import { fieldLabel } from '@/ui/styles'

const props = withDefaults(
  defineProps<{
    heading: string
    word: string
    typeLabel: string
    confirmLabel: string
    keepLabel: string
    tone?: 'danger' | 'warning'
    busy?: boolean
    /** False while something else the window asks for is missing (nothing ticked). */
    ready?: boolean
    error?: string
  }>(),
  { tone: 'danger', busy: false, ready: true, error: '' },
)
const emit = defineEmits<{ confirm: [] }>()

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const typed = ref('')
const matches = computed(() => typed.value.trim().toUpperCase() === props.word)

function confirm() {
  if (matches.value && props.ready) emit('confirm')
}
function open() {
  typed.value = ''
  dialog.value?.showModal()
}
function close() {
  dialog.value?.close()
}
defineExpose({ open, close })
</script>
