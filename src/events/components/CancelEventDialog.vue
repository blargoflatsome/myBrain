<template>
  <AppDialog
    ref="dialog" size="custom"
    class="m-auto max-h-(--window-fit) w-[min(100%-2rem,28rem)] rounded-2xl border border-line bg-surface p-5 text-ink backdrop:bg-black/50"
    role="alertdialog"
    :aria-label="mode === 'cancel' ? m.headingCancel : m.headingDrop"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-3">
      <h2 class="text-lg font-semibold">{{ mode === 'cancel' ? m.headingCancel : m.headingDrop }}</h2>
      <template v-if="people.length">
        <p class="text-sm text-muted">{{ mode === 'cancel' ? m.whoCancel : m.whoDrop }}</p>
        <ul class="flex list-disc flex-col gap-0.5 pl-5 text-sm" data-testid="cancel-who">
          <li v-for="p in people" :key="p.invite_id">{{ p.name || p.email || p.phone }}</li>
        </ul>
        <p class="text-sm text-muted">{{ m.preview }}</p>
        <p class="rounded-xl bg-bg p-3 text-sm" data-testid="cancel-preview">{{ preview }}</p>
      </template>
      <p v-else-if="!error" class="text-sm text-muted">{{ m.nobody }}</p>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <div class="flex gap-2">
        <AppButton kind="warning" class="flex-1 disabled:opacity-50" :disabled="busy || !brain.online" @click="confirm">
          {{ mode === 'cancel' ? m.confirmCancel : m.confirmDrop }}
        </AppButton>
        <AppButton kind="secondary" class="flex-1" @click="dialog?.close()">{{ m.keep }}</AppButton>
      </div>
    </div>
    <CloseX @click="dialog?.close()" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 Cancelling: "Cancel and notify". The confirmation lists exactly who will be told and shows my message;
// nothing is sent unless I confirm. The creator cancels for everyone; an attendee only drops out.
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { useProfileStore } from '@/stores/profile'
import CloseX from '@/components/CloseX.vue'
import { computed, ref, watch } from 'vue'
import { useBrainStore } from '@/stores/brain'
import { eventPeople, type EventPerson, type ShareTarget } from '@/events/sharing'
import { fillMessage } from '@/events/guestMessages'
import { stillCounts } from '@/events/rules'
import { sayWhy } from '@/server/server'
import { messages } from '@/messages'
import type { EventRow } from '@/sync/types'

const props = defineProps<{ event: EventRow | null; mode: 'cancel' | 'drop' }>()
const emit = defineEmits<{ done: [ShareTarget[]]; close: [] }>()
const m = messages.cancelEvent
const brain = useBrainStore()

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const people = ref<EventPerson[]>([])
const template = ref('')
const error = ref('')
const busy = ref(false)

watch(
  () => props.event,
  async (e) => {
    if (!e) return dialog.value?.close()
    error.value = ''
    people.value = []
    dialog.value?.showModal()
    if (!brain.online) return (error.value = m.offline)
    people.value = (await eventPeople(e.id).catch(() => [])).filter((p) => !p.is_me && stillCounts(p.response))
    const data = await useProfileStore().load()
    template.value = (props.mode === 'cancel' ? data?.cancel_event_message : data?.cancel_dropout_message) ?? ''
  },
)

// The first person's copy, filled in as the server fills each one.
const preview = computed(() => (props.event ? fillMessage(template.value, people.value[0]?.name, props.event) : ''))

async function confirm() {
  const e = props.event
  if (!e) return
  if (!brain.online) return (error.value = m.offline)
  busy.value = true
  error.value = ''
  try {
    let targets: ShareTarget[] = []
    if (props.mode === 'cancel') {
      targets = await brain.cancelEvent(e)
    } else {
      await brain.dropOut(e.id)
    }
    dialog.value?.close()
    emit('done', targets)
  } catch (err) {
    error.value = sayWhy(err, { offline: m.offline, limit: m.failed, failed: m.failed })
  } finally {
    busy.value = false
  }
}
</script>
