<template>
  <AppDialog
    ref="dialog" size="custom"
    class="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/50 md:m-auto md:h-auto md:max-h-[90dvh] md:max-w-xl md:rounded-2xl md:border md:border-line"
    :aria-label="messages.capture.windowLabel"
    data-testid="capture-dialog"
    @close="capture.close()"
  >
    <div class="flex flex-col gap-3 px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div class="-mx-4 flex min-h-11 items-center border-b border-line px-4 pr-14 pb-3">
        <span class="text-sm font-medium text-muted">{{ messages.capture.windowLabel }}</span>
      </div>
      <CaptureForm v-if="capture.isOpen" :key="capture.opened" />
    </div>
    <CloseX :label="messages.capture.close" @click="capture.close()" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 Quick capture: the Capture window, over the current page. Full screen on a phone, centred on wider screens.
import AppDialog from '@/components/AppDialog.vue'
import CloseX from '@/components/CloseX.vue'
import { defineAsyncComponent, nextTick, onScopeDispose, ref, watch } from 'vue'
import { START_LOCATION, useRouter } from 'vue-router'
import { useCaptureStore } from '@/stores/capture'
import { messages } from '@/messages'

// The form loads when the window first opens, so it isn't part of the app's first download.
const CaptureForm = defineAsyncComponent(() => import('@/capture/components/CaptureForm.vue'))
const capture = useCaptureStore()
const router = useRouter()
const dialog = ref<InstanceType<typeof AppDialog> | null>(null)

watch(
  () => capture.isOpen,
  async (open) => {
    await nextTick()
    if (open && !dialog.value?.open) dialog.value?.showModal()
    if (!open && dialog.value?.open) dialog.value.close()
  },
)
// Moving to another page closes it. The app's first navigation doesn't count: the Capture button can be tapped
// while the first page is still loading, and that must not close the window it just opened.
onScopeDispose(router.afterEach((to, from) => {
  if (from !== START_LOCATION && to.fullPath !== from.fullPath) capture.close()
}))
</script>
