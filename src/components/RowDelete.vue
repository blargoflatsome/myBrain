<template>
  <AppButton kind="bare" :class="danger ? rowDeleteDanger : rowDelete" :aria-label="label" data-testid="row-delete" @click="emit('click')">
    <AppIcon name="trash" size="size-5" />
  </AppButton>
</template>

<script setup lang="ts">
// SPEC §2 Rows look alike everywhere: the trash can that ends every list row I can edit (the title opens the editor).
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { rowDelete, rowDeleteDanger } from '@/ui/styles'

defineProps<{ label: string; /** Red, where deleting is the only choice offered (Up next's stuck task). */ danger?: boolean }>()
const emit = defineEmits<{ click: [] }>()
</script>
