<template>
  <SectionCard data-testid="event-settings">
    <h3 class="font-semibold">{{ m.heading }}</h3>
    <template v-if="loaded">
      <label :class="fieldLabel">
        {{ m.phone }}
        <TextInput v-model="phone" v-field-error="phoneError" type="tel" autocomplete="tel" />
      </label>
      <FieldError :of="phoneError" />
      <label class="flex items-center justify-between gap-4">
        <span><span class="font-medium">{{ m.shareAvailability }}</span><span class="block text-xs text-muted">{{ m.shareAvailabilityHint }}</span></span>
        <CheckBox v-model="shareAvailability" />
      </label>
      <label :class="fieldLabel">
        {{ m.dropoutMessage }}
        <TextArea v-model="dropoutMessage" class="py-2" rows="3" />
      </label>
      <label :class="fieldLabel">
        {{ m.cancelMessage }}
        <TextArea v-model="cancelMessage" class="py-2" rows="3" />
      </label>
      <p class="-mt-2 text-xs text-muted">{{ m.variables }}</p>
      <p v-if="settingSave.failed" class="text-sm text-danger" role="alert">{{ settingSave.notice }}</p>
      <div class="flex items-center gap-3">
        <AppButton kind="primarySmall" @click="save">{{ m.save }}</AppButton>
        <p v-if="!settingSave.failed && settingSave.notice" class="text-sm text-muted" role="status">{{ settingSave.notice }}</p>
      </div>
    </template>
  </SectionCard>
</template>

<script setup lang="ts">
// SPEC §5 Accounts and contact info, Cancelling: phone number, whether my free/busy is shared, and my two cancellation messages.
import SectionCard from '@/components/SectionCard.vue'
import TextInput from '@/components/TextInput.vue'
import TextArea from '@/components/TextArea.vue'
import CheckBox from '@/components/CheckBox.vue'
import AppButton from '@/components/AppButton.vue'
import { useProfileStore } from '@/stores/profile'
import { useSettingSave } from '@/composables/useSettingSave'
import FieldError from '@/components/FieldError.vue'
import { useFieldError, vFieldError } from '@/composables/useFieldError'
import { onMounted, ref } from 'vue'
import { isPhone } from '@/events/contacts'
import { messages } from '@/messages'
import { fieldLabel } from '@/ui/styles'

const m = messages.eventSettings
const w = messages.welcome

const loaded = ref(false)
const phone = ref('')
const shareAvailability = ref(true)
const dropoutMessage = ref('')
const cancelMessage = ref('')
// A phone number that isn't one is refused beside it; the save's own note says Saved, or why not, as an alert when it failed.
const phoneError = useFieldError()
const settingSave = useSettingSave()

onMounted(async () => {
  const data = await useProfileStore().load()
  if (!data) return
  phone.value = data.phone ?? ''
  shareAvailability.value = data.share_availability ?? true
  dropoutMessage.value = data.cancel_dropout_message ?? ''
  cancelMessage.value = data.cancel_event_message ?? ''
  loaded.value = true
})

async function save() {
  if (phone.value.trim() && !isPhone(phone.value)) {
    settingSave.clear()
    return phoneError.refuse(w.phoneError)
  }
  await settingSave.saveProfile({
    phone: phone.value.trim() || null,
    share_availability: shareAvailability.value,
    cancel_dropout_message: dropoutMessage.value.trim() || undefined,
    cancel_event_message: cancelMessage.value.trim() || undefined,
  })
}
</script>
