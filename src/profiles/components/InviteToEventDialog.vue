<template>
  <AppDialog ref="dialog" :aria-label="m.inviteHeading(name)" data-testid="invite-to-event">
    <div class="flex flex-col gap-4 p-5">
      <h2 class="pr-10 text-lg font-semibold [overflow-wrap:anywhere]">{{ m.inviteHeading(name) }}</h2>
      <form v-if="choices.length" class="flex flex-col gap-3" novalidate @submit.prevent="send">
        <label :class="fieldLabel">
          {{ m.pickEvent }}
          <SelectField v-model="picked" data-testid="invite-event-choice">
            <option v-for="c in choices" :key="c.event.id" :value="c.event.id" :disabled="c.state !== 'open'">
              {{ optionText(c) }}
            </option>
          </SelectField>
        </label>
        <AppButton kind="primary" type="submit" class="self-start" :disabled="!picked || sending">{{ m.send }}</AppButton>
      </form>
      <p v-else class="text-sm text-muted">{{ m.noEvents }}</p>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <p class="text-sm text-muted" role="status" data-testid="invite-status">{{ status }}</p>
      <div class="flex flex-col gap-2 border-t border-line pt-4">
        <span class="text-sm text-muted">{{ m.orNew }}</span>
        <AppButton kind="secondary" class="self-start" @click="startNew">{{ m.newEvent }}</AppButton>
      </div>
    </div>
    <CloseX @click="dialog?.close()" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 Profiles, Invite to event: invite a connection to one of my upcoming events, or start a new event with
// them already added.
import SelectField from '@/components/SelectField.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { useRows } from '@/sync/useRows'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import CloseX from '@/components/CloseX.vue'
import { useToday } from '@/composables/useToday'
import { startEventWith } from '@/events/startWith'
import { inviteChoices, type InviteChoice } from '@/profiles/rules'
import { messages } from '@/messages'
import { useBrainStore } from '@/stores/brain'
import { dayTimeLabel } from '@/ui/dates'
import { fieldLabel } from '@/ui/styles'

const props = defineProps<{ friendId: string; name: string; invitedEvents: string[] }>()
const emit = defineEmits<{ invited: [eventId: string] }>()
const m = messages.personProfile
const brain = useBrainStore()
const router = useRouter()
const { today } = useToday()

const events = useRows('events')
const invites = useRows('event_invites')
const choices = computed(() => inviteChoices(events.value, invites.value, new Set(props.invitedEvents), brain.userId ?? '', today.value))
const picked = ref('')
// The soonest event they can be invited to is chosen, also when my events arrive after the window opened.
watch(choices, (list) => {
  if (!list.some((c) => c.event.id === picked.value && c.state === 'open')) picked.value = list.find((c) => c.state === 'open')?.event.id ?? ''
})

function optionText(c: InviteChoice) {
  const base = `${c.event.title} · ${dayTimeLabel(c.next, c.event.start_time)}`
  return c.state === 'invited' ? `${base} · ${m.invited}` : c.state === 'full' ? `${base} · ${m.full}` : base
}

const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const sending = ref(false)
const status = ref('')
const error = ref('')
async function send() {
  const choice = choices.value.find((c) => c.event.id === picked.value && c.state === 'open')
  if (!choice) return
  sending.value = true
  error.value = ''
  try {
    await brain.inviteToEvent(choice.event, [{ user_id: props.friendId, name: props.name }])
    status.value = m.sent(props.name, choice.event.title)
    emit('invited', choice.event.id)
  } catch {
    error.value = m.failed
  } finally {
    sending.value = false
  }
}

function startNew() {
  startEventWith({ user_id: props.friendId, name: props.name })
  dialog.value?.close()
  void router.push('/calendar')
}

defineExpose({
  open: () => {
    status.value = ''
    error.value = ''
    picked.value = choices.value.find((c) => c.state === 'open')?.event.id ?? ''
    dialog.value?.showModal()
  },
})
</script>
