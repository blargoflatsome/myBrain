<template>
  <SectionCard aria-labelledby="account-color-palette" data-testid="color-palette-setting">
    <h2 id="account-color-palette" class="font-semibold">{{ m.title }}</h2>
    <MoreOptions ref="picker" :title="m.title" test-id="color-palette-picker" @keydown.esc="picker?.close()">
      <template #summary>
        <span class="flex min-w-0 items-center gap-3">
          <span class="sr-only">{{ m.title }}</span>
          <span class="size-5 shrink-0 rounded-[32%] bg-(--palette-accent)" :data-palette-accent="activeColorPalette" aria-hidden="true" />
          <span>
            {{ m.options[colorPaletteChoice] }}
            <span v-if="colorPaletteChoice === 'rainbow'" class="block text-xs font-normal text-muted">
              {{ m.rainbowNow(m.options[activeColorPalette]) }}
            </span>
          </span>
        </span>
      </template>
      <ul class="grid max-h-80 gap-2 overflow-y-auto p-1 sm:grid-cols-2" :aria-label="m.title">
        <li v-for="palette in options" :key="palette">
          <AppButton
            kind="paletteChoice"
            :on="palette === colorPaletteChoice"
            :aria-pressed="palette === colorPaletteChoice"
            :aria-label="m.options[palette]"
            @click="select(palette)"
          >
            <span class="flex min-w-0 flex-1 items-center gap-2">
              <span
                class="size-5 shrink-0 rounded-[32%] bg-(--palette-accent)"
                :data-palette-accent="palette === 'rainbow' ? activeColorPalette : palette"
                aria-hidden="true"
              />
              <span>{{ m.options[palette] }}</span>
            </span>
          </AppButton>
        </li>
      </ul>
    </MoreOptions>
    <p class="min-h-5 text-sm text-muted" role="status">{{ saving.notice }}</p>
  </SectionCard>
</template>

<script setup lang="ts">
// SPEC §5 Account page, Color palette: a dropdown with labeled color samples and the chosen palette in view.
import { ref } from 'vue'
import AppButton from '@/components/AppButton.vue'
import MoreOptions from '@/components/MoreOptions.vue'
import SectionCard from '@/components/SectionCard.vue'
import { useSettingSave } from '@/composables/useSettingSave'
import { messages } from '@/messages'
import { activeColorPalette, chooseColorPalette, colorPaletteChoice } from '@/ui/colorPalette'
import { huePalettes, type PaletteChoice } from '@/ui/palettes'

const m = messages.colorPalette
const saving = useSettingSave()
const picker = ref<InstanceType<typeof MoreOptions> | null>(null)
const options = ['default', ...huePalettes.map(({ id }) => id), 'rainbow'] as const

function select(palette: PaletteChoice) {
  void saving.save(async () => chooseColorPalette(palette) ? null : 'failed')
  picker.value?.close()
}
</script>
