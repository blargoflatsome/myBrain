<template>
  <div class="flex flex-col gap-8">
    <HowOften v-model="weekInterval" v-model:monthly="monthly" :start-date="startDate" />
    <div v-if="!monthly" class="flex flex-col gap-1">
      <span :id="`${uid}-days`" class="text-sm text-muted pb-2">{{ m.weekdays }}</span>
      <WeekdayPicker v-model="weekdays" :labelledby="`${uid}-days`" group-class="flex flex-wrap justify-between" />
    </div>
    <DateInput v-model="startDate" :label="m.startDate" :min="minStart" required :surface="surface" />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Habits and Routines: how often something repeats, the weekdays it repeats on (not for monthly, which
// repeats on the start date's day) and when it starts. One form for habits and routines, so they schedule the same way.
import type { FieldSurface } from '@/ui/styles'
import { useId } from 'vue'
import HowOften from '@/components/HowOften.vue'
import WeekdayPicker from '@/components/WeekdayPicker.vue'
import DateInput from '@/components/DateInput.vue'
import { messages } from '@/messages'

defineProps<{ minStart: string; surface: FieldSurface }>()
// jscpd:ignore-start
const weekInterval = defineModel<number>('weekInterval', { required: true })
const monthly = defineModel<boolean>('monthly', { required: true })
const weekdays = defineModel<number[]>('weekdays', { required: true })
const startDate = defineModel<string>('startDate', { required: true })
// jscpd:ignore-end
const m = messages.howOften
const uid = useId()
</script>
