<template>
  <SectionCard v-if="wide" aria-labelledby="account-page-width" data-testid="page-width-setting">
    <div>
      <h2 id="account-page-width" class="font-semibold">{{ m.title }}</h2>
      <p class="text-sm text-muted">{{ m.hint }}</p>
    </div>
    <label class="flex min-h-11 items-center gap-3">
      <CheckBox :model-value="full" data-testid="full-width" @update:model-value="(on) => saving.save(async () => setFullWidth(on === true))" />
      <span>{{ m.full }}</span>
    </label>
    <p class="min-h-5 text-sm text-muted" role="status">{{ saving.notice }}</p>
  </SectionCard>
</template>

<script setup lang="ts">
// SPEC §5 Account page, Page width: kept on this device, saved as soon as I change it. A phone has no room to spare,
// so it isn't offered there.
import SectionCard from '@/components/SectionCard.vue'
import CheckBox from '@/components/CheckBox.vue'
import { useSettingSave } from '@/composables/useSettingSave'
import { useWideScreen } from '@/composables/useWideScreen'
import { messages } from '@/messages'
import { setFullWidth, usesFullWidth } from '@/ui/pageWidth'

const m = messages.pageWidth
const wide = useWideScreen()
const full = usesFullWidth()
const saving = useSettingSave()
</script>
