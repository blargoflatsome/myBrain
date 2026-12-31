<template>
  <SectionCard aria-labelledby="account-hide-done" data-testid="hide-done-settings">
    <div>
      <h2 id="account-hide-done" class="font-semibold">{{ m.title }}</h2>
      <p class="text-sm text-muted">{{ m.hint }}</p>
    </div>
    <div class="flex flex-col">
      <label v-for="what in HIDEABLE" :key="what" class="flex min-h-11 items-center gap-3">
        <CheckBox :model-value="hidesDone(what)" :data-testid="`hide-done-${what}`" @update:model-value="(on) => choose(what, on === true)" />
        <span>{{ m[what] }}</span>
      </label>
    </div>
    <p class="min-h-5 text-sm text-muted" role="status">{{ saving.notice }}</p>
  </SectionCard>
</template>

<script setup lang="ts">
// SPEC §5 Account page, Hide what's done: two choices kept on this device, saved as soon as I change them.
import SectionCard from '@/components/SectionCard.vue'
import CheckBox from '@/components/CheckBox.vue'
import { useSettingSave } from '@/composables/useSettingSave'
import { messages } from '@/messages'
import { HIDEABLE, hidesDone, setHidesDone, type Hideable } from '@/ui/hideDone'

const m = messages.hideDone
const saving = useSettingSave()
const choose = (what: Hideable, on: boolean) => saving.save(async () => setHidesDone(what, on))
</script>
