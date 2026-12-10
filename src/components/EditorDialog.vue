<template>
  <dialog ref="dialog" :class="boxClass ?? dialogBox" :aria-label="heading" @close="emit('close')">
    <!-- Built only while open: a closed editor would otherwise load and run the formatting editor on every page
         that has one (wiki my-brain-ui). -->
    <form v-if="open" class="flex flex-col gap-8 p-5" novalidate :data-testid="testId" @submit.prevent="submit">
      <h2 class="text-lg font-semibold">{{ heading }}</h2>
      <slot />
      <div class="flex flex-wrap gap-2">
        <AppButton kind="primary" type="submit" class="flex-1" :busy="saving">{{ saveLabel }}</AppButton>
        <AppButton kind="secondary" @click="close">{{ closeLabel }}</AppButton>
      </div>
      <slot name="actions" />
      <button v-if="deleteLabel" type="button" :class="deleteLink" @click="emit('delete')">{{ deleteLabel }}</button>
    </form>
    <CloseX @click="close" />
  </dialog>
</template>

<script setup lang="ts">
// SPEC §2 Windows: the editor window every item uses: heading, its fields, Save and Close, extra actions, then the
// quiet Delete link, and the close ✕. It opens while `open` is true; closing it any way emits close.
// Each editor checks its own fields on Save (novalidate: never the browser's pop-up, SPEC §5 Forms).
import AppButton from '@/components/AppButton.vue'
import { nextTick, ref, watch } from 'vue'
import CloseX from '@/components/CloseX.vue'
import { deleteLink, dialogBox } from '@/ui/styles'

const props = withDefaults(
  defineProps<{
    open: boolean
    heading: string
    saveLabel: string
    closeLabel: string
    /** Shown only when given (new items have nothing to delete). */
    deleteLabel?: string | null
    boxClass?: string
    testId?: string
    /** Taken as a prop so a save that takes a moment shows Save's spinner (SPEC §2 Buttons). */
    onSave?: () => unknown
  }>(),
  { deleteLabel: null, boxClass: undefined, testId: undefined, onSave: undefined },
)
const emit = defineEmits<{ delete: []; close: [] }>()

const saving = ref(false)
async function submit() {
  if (saving.value) return
  const answer = props.onSave?.()
  if (!(answer instanceof Promise)) return
  saving.value = true
  try {
    await answer
  } finally {
    saving.value = false
  }
}

const dialog = ref<HTMLDialogElement | null>(null)
function close() {
  dialog.value?.close()
}
watch(
  () => props.open,
  async (open) => {
    if (!open) return close()
    // After the form is drawn, so the window's first field gets focus.
    await nextTick()
    if (!dialog.value?.open) dialog.value?.showModal()
  },
  { immediate: true },
)
defineExpose({ close })
</script>
