<template>
  <EditorDialog
    :open="!!event"
    :heading="isNew ? m.editor.newHeading : m.editor.heading"
    :save-label="m.editor.save"
    :close-label="m.editor.close"
    :delete-label="isNew ? null : m.editor.delete"
    box-class="m-auto max-h-[92dvh] w-[min(100%-2rem,32rem)] rounded-2xl border border-line bg-surface p-0 text-ink backdrop:bg-black/40"
    @save="save"
    @delete="askDelete"
    @close="emit('close')"
  >
    <label :class="fieldLabel">
      <span class="pb-2">{{ m.editor.title }}</span>
      <TextInput v-model="title" v-field-error="titleError" maxlength="500" />
    </label>
    <FieldError :of="titleError" />
    <NotesEditor v-model="notes" :label="m.editor.notes" test-id="event-notes" />
    <!-- SPEC §5 Calendar: when it happens, folded into Schedule (open for a new event; its summary says when). -->
    <MoreOptions :title="m.editor.schedule" :summary="scheduleSummary" :start-open="scheduleOpen" test-id="event-schedule">
      <label class="flex items-center justify-between gap-4">
        <span class="font-medium">{{ m.editor.allDay }}</span>
        <CheckBox v-model="allDay" class="size-5 accent-[var(--accent)]" />
      </label>
      <fieldset class="grid grid-cols-2 gap-3">
        <legend class="mb-1 text-sm font-medium pb-3">{{ m.editor.start }}</legend>
        <DateInput v-model="startDate" :class="allDay ? 'col-span-2' : ''" :label="m.editor.date" :aria-label="`${m.editor.start} ${m.editor.date}`" required surface="card" />
        <TimeInput v-if="!allDay" v-model="startTime" :label="m.editor.time" :aria-label="`${m.editor.start} ${m.editor.time}`" surface="card" />
      </fieldset>
      <fieldset class="grid grid-cols-2 gap-3">
        <legend class="mb-1 text-sm font-medium pb-3">{{ m.editor.end }}</legend>
        <DateInput v-model="endDate" v-field-error="endDateError" :class="allDay ? 'col-span-2' : ''" :label="m.editor.date" :aria-label="`${m.editor.end} ${m.editor.date}`" required surface="card" />
        <TimeInput v-if="!allDay" v-model="endTime" v-field-error="endTimeError" :label="m.editor.time" :aria-label="`${m.editor.end} ${m.editor.time}`" surface="card" />
        <FieldError :of="endDateError" class="col-span-2" />
        <FieldError :of="endTimeError" class="col-span-2" />
      </fieldset>
      <label :class="fieldLabel">
        <span class="pb-2">{{ m.editor.repeat }}</span>
        <SelectField v-model="repeat">
          <option v-for="r in REPEATS" :key="r" :value="r">{{ m.repeat[r] }}</option>
        </SelectField>
      </label>
      <label :class="fieldLabel">
        <span class="pb-2">{{ m.editor.reminder }}</span>
        <SelectField v-model="reminder">
          <option v-for="r in REMINDERS" :key="String(r)" :value="r">{{ m.reminder(r) }}</option>
        </SelectField>
        <span v-if="allDay && reminder !== null" class="text-xs">{{ m.editor.reminderAllDay }}</span>
      </label>
      <ChoiceChips :label="m.editor.showAs" :options="showAsOptions" :model-value="showAsShown" test-id="event-show-as" @update:model-value="showAs = $event" />
      <FindATime
        v-if="schedulingPeople.length && !event?.cancelled_at"
        :scheduling="scheduling"
        :people="schedulingPeople"
        @pick="useSuggestion"
      />
    </MoreOptions>

    <!-- SPEC §5 Shared events: who's going, then inviting people, folded into Attendees. -->
    <EventPeople
      v-if="event && !event.cancelled_at"
      v-model="people"
      :event-id="event.id"
      :is-new="isNew"
      :statuses="scheduling.statuses.value"
      @invited="invited = $event"
    >
      <label class="flex items-center justify-between gap-4 text-sm">
        <span><span class="font-medium">{{ c.showGuests }}</span><span class="block text-xs text-muted">{{ c.showGuestsHint }}</span></span>
        <CheckBox v-model="showGuests" />
      </label>
    </EventPeople>
    <p v-if="event?.cancelled_at" class="rounded-xl bg-bg p-3 text-sm" role="status">{{ messages.invites.cancelledNote }}</p>
    <template #actions>
      <AppButton v-if="!isNew && event && !event.cancelled_at" kind="warningOutline" @click="emit('cancel', event)">
        {{ messages.cancelEvent.button }}
      </AppButton>
    </template>
  </EditorDialog>

  <ConfirmDialog
    ref="confirmDialog"
    :heading="m.confirmDelete.heading"
    :body="m.confirmDelete.body(event?.title ?? '', (event?.repeat ?? 'never') !== 'never')"
    :confirm-label="m.confirmDelete.confirm"
    :keep-label="m.confirmDelete.keep"
    @confirm="confirmDelete"
  />
</template>

<script setup lang="ts">
// SPEC §5 Calendar and reminders: add or edit a personal event: title, start and end (or all day), repeat,
// reminder, notes. Delete asks first; deleting a repeating event deletes the whole series.
import TextInput from '@/components/TextInput.vue'
import SelectField from '@/components/SelectField.vue'
import CheckBox from '@/components/CheckBox.vue'
import AppButton from '@/components/AppButton.vue'
import { readRows } from '@/sync/useRows'
import EditorDialog from '@/components/EditorDialog.vue'
import TimeInput from '@/components/TimeInput.vue'
import DateInput from '@/components/DateInput.vue'
import FieldError from '@/components/FieldError.vue'
import { useFieldError, vFieldError } from '@/composables/useFieldError'
import MoreOptions from '@/components/MoreOptions.vue'
import NotesEditor from '@/components/NotesEditor.vue'
import { storedNotes } from '@/journal/body'
import { computed, ref, watch } from 'vue'
import EventPeople from '@/events/components/EventPeople.vue'
import FindATime from '@/events/components/FindATime.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import { useScheduling, type SchedulingPerson } from '@/events/useScheduling'
import type { EventPerson, PersonToInvite } from '@/events/sharing'
import { eventProblem, nextWholeHour, REMINDERS, REPEATS } from '@/events/rules'
import { messages } from '@/messages'
import type { EventRepeat, EventRow } from '@/sync/types'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { fieldLabel } from '@/ui/styles'
import { dayLabel, timeLabel } from '@/ui/dates'

const props = defineProps<{ event: EventRow | null; isNew: boolean; withPeople?: PersonToInvite[] }>()
const emit = defineEmits<{ save: [EventRow, PersonToInvite[]]; delete: [EventRow, boolean]; close: []; cancel: [EventRow] }>()
const m = messages.calendar
const c = messages.connections
// Whether attendees see who else is going (SPEC §10 Connections).
const showGuests = ref(true)

const confirmDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const title = ref('')
const allDay = ref(false)
const startDate = ref('')
const startTime = ref('09:00')
const endDate = ref('')
const endTime = ref('10:00')
const repeat = ref<EventRepeat>('never')
// Turning All day off fills in a time, so the time boxes are never empty (SPEC §5 Calendar).
watch(allDay, (on) => {
  // The end time it refused comes and goes with the time box.
  endTimeError.clear()
  if (on || startTime.value) return
  startTime.value = nextWholeHour()
  endTime.value = `${String(Math.min(Number(startTime.value.slice(0, 2)) + 1, 23)).padStart(2, '0')}:${startTime.value === '23:00' ? '59' : '00'}`
})
const reminder = ref<number | null>(null)
const notes = ref('')
// More details opens by itself when something in it is set.
// Schedule starts open for a new event, so its date and time are in view while I set them.
const scheduleOpen = ref(false)
/** "Tue, Nov 10 · 9:00 am – 10:00 am, every week": when it is, shown on the closed Schedule fold-out. */
const scheduleSummary = computed(() => {
  if (!startDate.value) return ''
  const sameDay = !endDate.value || endDate.value === startDate.value
  const when = allDay.value
    ? `${dayLabel(startDate.value)}${sameDay ? '' : ` – ${dayLabel(endDate.value)}`} · ${m.editor.allDay}`
    : `${dayLabel(startDate.value)} · ${timeLabel(startTime.value)} – ${sameDay ? '' : `${dayLabel(endDate.value)} · `}${timeLabel(endTime.value)}`
  return repeat.value === 'never' ? when : `${when}, ${m.repeat[repeat.value].toLowerCase()}`
})
// SPEC §5 Forms: why Save was refused, beside the field it's about.
const titleError = useFieldError()
const endDateError = useFieldError()
const endTimeError = useFieldError()
// People to invite when saving (SPEC §5 Shared events).
const people = ref<PersonToInvite[]>([])
// SPEC §10 Scheduler: Show me as. Null keeps the usual rule (timed events busy, all-day events free).
const showAs = ref<'busy' | 'free' | null>(null)
const showAsShown = computed(() => showAs.value ?? (allDay.value ? 'free' : 'busy'))
const showAsOptions = [
  { value: 'busy' as const, label: m.editor.showAsOptions.busy },
  { value: 'free' as const, label: m.editor.showAsOptions.free },
]
// SPEC §10 Scheduler: the connections on this event (invited, and about to be) and whether each is free.
const invited = ref<EventPerson[]>([])
const schedulingPeople = computed<SchedulingPerson[]>(() => [
  ...invited.value.filter((p) => p.user_id).map((p) => ({ id: p.user_id!, name: p.name || '', optional: !!p.optional })),
  ...people.value.filter((p) => p.user_id).map((p) => ({ id: p.user_id!, name: p.name || '', optional: !!p.optional })),
])
const scheduling = useScheduling(
  schedulingPeople,
  computed(() => ({ startDate: startDate.value, startTime: allDay.value ? null : startTime.value, endDate: endDate.value || startDate.value, endTime: allDay.value ? null : endTime.value })),
)
// A time picked from Find a time.
function useSuggestion(s: { date: string; start: string; end: string }) {
  allDay.value = false
  startDate.value = s.date
  endDate.value = s.date
  startTime.value = s.start
  endTime.value = s.end
}

watch(
  () => props.event,
  (e) => {
    if (!e) return
    title.value = e.title
    allDay.value = !e.start_time
    startDate.value = e.start_date
    endDate.value = e.end_date
    startTime.value = e.start_time?.slice(0, 5) ?? '09:00'
    endTime.value = e.end_time?.slice(0, 5) ?? '10:00'
    repeat.value = e.repeat
    reminder.value = e.reminder_minutes
    showGuests.value = e.show_guests ?? true
    showAs.value = e.show_as ?? null
    invited.value = []
    notes.value = e.notes ?? ''
    scheduleOpen.value = props.isNew
    for (const f of [titleError, endDateError, endTimeError]) f.clear()
    people.value = props.isNew ? [...(props.withPeople ?? [])] : []
  },
)
// Moving the start keeps the end after it.
watch(startDate, (d, before) => {
  if (!before || !endDate.value) return
  if (endDate.value < d) endDate.value = d
})

const draft = computed<EventRow | null>(() =>
  props.event
    ? {
        ...props.event,
        title: title.value.trim(),
        start_date: startDate.value,
        end_date: endDate.value || startDate.value,
        start_time: allDay.value ? null : startTime.value,
        end_time: allDay.value ? null : endTime.value,
        repeat: repeat.value,
        reminder_minutes: reminder.value,
        show_guests: showGuests.value,
        show_as: showAs.value,
        notes: storedNotes(notes.value),
      }
    : null,
)

async function save() {
  const row = draft.value
  if (!row) return
  // Only this Save's answer shows.
  for (const f of [titleError, endDateError, endTimeError]) f.clear()
  const problem = eventProblem(row)
  if (problem) {
    // The end date is the problem when it's before the start; otherwise it's the end time on the same day.
    if (problem === 'title') return titleError.refuse(messages.forms.titleNeeded)
    return (row.end_date < row.start_date ? endDateError : endTimeError).refuse(m.editor.endError)
  }
  emit('save', row, people.value)
}
// An event with people invited asks first (it affects them); one without goes straight away, with Undo (SPEC §2).
async function askDelete() {
  const e = props.event
  if (!e) return
  const invites = await readRows((db) => db.event_invites.where('event_id').equals(e.id).toArray())
  if (invites.length) confirmDialog.value?.open()
  else emit('delete', e, false)
}
function confirmDelete() {
  if (props.event) emit('delete', props.event, true)
  confirmDialog.value?.close()
}
</script>
