<template>
  <dialog ref="el" :class="[dialogLooks[size], dialogTones[tone], flush ? '' : dialogPadding(size), hung ? dialogHung : '']"><slot /></dialog>
</template>

<script setup lang="ts">
// SPEC §2 Every window is one window: the one window box, which sets everything about it (size, colour, border,
// padding, dimmed page); callers pick a `size` and pass no classes (lint: mentok/shared-look). Its parent opens it like
// a <dialog> (`showModal()`, `close()`, `open` says whether it's open) or by setting the `open` prop; @close, @cancel
// and every attribute land on the <dialog>.
import { onMounted, ref, watch } from 'vue'
import { dialogHung, dialogLooks, dialogPadding, dialogTones, type DialogSize, type DialogTone } from '@/ui/styles'

const props = withDefaults(
  defineProps<{
    size?: DialogSize
    tone?: DialogTone
    /** The contents run to the window's edges and leave their own room: a list that scrolls inside it, an editor. */
    flush?: boolean
    /** A `fullOnPhone` window that hangs near the top, so it doesn't jump as its results grow. */
    hung?: boolean
    /** When given, the window is open while this is true. */
    open?: boolean
  }>(),
  { size: 'standard', tone: 'page', flush: false, hung: false, open: undefined },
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
