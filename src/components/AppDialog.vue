<template>
  <dialog ref="el" :class="dialogLooks[size]"><slot /></dialog>
</template>

<script setup lang="ts">
// SPEC §2 Accessible to everyone, Windows: the one window box. Its parent opens it like a <dialog> (`showModal()`,
// `close()`, `open` says whether it's open) or by setting the `open` prop; @close, @cancel and every attribute land on
// the <dialog>.
import { onMounted, ref, watch } from 'vue'
import { dialogLooks } from '@/ui/styles'

const props = withDefaults(
  defineProps<{
    size?: keyof typeof dialogLooks
    /** When given, the window is open while this is true. */
    open?: boolean
  }>(),
  { size: 'window', open: undefined },
)
const el = ref<HTMLDialogElement | null>(null)
function show() {
  if (el.value && !el.value.open) el.value.showModal()
}
function hide() {
  el.value?.close()
}
function follow(on: boolean | undefined) {
  if (on === undefined) return
  if (on) show()
  else hide()
}
watch(() => props.open, follow, { flush: 'post' })
onMounted(() => follow(props.open))
defineExpose({
  showModal: show,
  close: hide,
  get open() {
    return el.value?.open ?? false
  },
  el,
})
</script>
