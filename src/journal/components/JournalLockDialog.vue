<template>
  <AppDialog
    ref="dialog" size="custom"
    class="m-auto max-h-[min(92dvh,var(--window-fit))] w-[min(28rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-line bg-bg p-5 text-ink backdrop:bg-black/60"
    :aria-labelledby="`${uid}-heading`"
    data-testid="journal-lock-dialog"
    @close="reset"
  >
    <div v-if="action" class="flex flex-col gap-4">
      <h2 :id="`${uid}-heading`" class="pr-10 text-xl font-bold">{{ heading }}</h2>

      <template v-if="step === 'prove'">
        <p class="text-sm text-muted">{{ m.proveIntro }}</p>
        <UnlockForm purpose="prove" :submit-label="m.next" @proved="onProved" />
      </template>

      <form v-else-if="step === 'passphrase'" class="flex flex-col gap-4" novalidate @submit.prevent="savePassphrase">
        <template v-if="action !== 'passphrase'">
          <p class="text-sm">{{ m.setupIntro }}</p>
          <p class="text-sm font-semibold">{{ m.setupWarning }}</p>
        </template>
        <PassphraseFields v-model:passphrase="passphrase" v-model:repeat="repeat" :problem="shownProblem" />
        <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
        <AppButton kind="primary" type="submit" class="self-start" :disabled="busy" data-testid="passphrase-next">
          {{ busy ? m.working : action === 'passphrase' ? m.changePassphrase : m.next }}
        </AppButton>
      </form>

      <template v-else-if="step === 'recovery'">
        <RecoveryKeyShow v-model:saved="savedRecovery" :recovery-key="recoveryKey" />
        <p v-if="action !== 'recovery'" class="text-xs text-muted">{{ m.oldCopies }}</p>
        <AppButton kind="primary" class="self-start" :disabled="!savedRecovery" data-testid="recovery-next" @click="afterRecovery">
          {{ after === 'passkey' ? m.next : m.done }}
        </AppButton>
      </template>

      <form v-else-if="step === 'passkey'" class="flex flex-col gap-4" novalidate @submit.prevent="addPasskey">
        <p class="text-sm">{{ m.passkeyIntro }}</p>
        <label :class="fieldLabel">
          {{ m.passkeyName }}
          <TextInput v-model="passkeyName" maxlength="120" data-testid="passkey-name" />
        </label>
        <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
        <div class="flex flex-wrap gap-2">
          <AppButton kind="primary" type="submit" :disabled="busy || !passkeyName.trim()" data-testid="passkey-add">{{ busy ? m.working : m.addPasskey }}</AppButton>
          <AppButton kind="secondary" @click="close">{{ action === 'passkey' ? m.close : m.skip }}</AppButton>
        </div>
      </form>

      <template v-else-if="step === 'off'">
        <p>{{ m.turnOffBody }}</p>
        <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
        <div class="flex flex-col gap-2 sm:flex-row">
          <AppButton kind="warning" class="flex-1" :disabled="busy" data-testid="turn-off-confirm" @click="turnOff">{{ m.turnOff }}</AppButton>
          <AppButton kind="secondary" class="flex-1" @click="close">{{ m.keep }}</AppButton>
        </div>
      </template>

      <template v-else-if="step === 'done'">
        <p role="status">{{ doneNote }}</p>
        <AppButton kind="primary" class="self-start" @click="close">{{ m.done }}</AppButton>
      </template>
    </div>
    <CloseX :label="m.close" @click="close" />
  </AppDialog>
</template>

<script setup lang="ts">
// SPEC §5 Locking my journal: every lock flow in one window, its screens in the order `lockSteps` gives.
import TextInput from '@/components/TextInput.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { computed, ref, useId } from 'vue'
import CloseX from '@/components/CloseX.vue'
import PassphraseFields from '@/journal/components/PassphraseFields.vue'
import RecoveryKeyShow from '@/journal/components/RecoveryKeyShow.vue'
import UnlockForm from '@/journal/components/UnlockForm.vue'
import { useBrainStore } from '@/stores/brain'
import { useProfileStore } from '@/stores/profile'
import type { JournalKeyBytes, LockAction } from '@/journal/lockActions'
import { nextStep, lockSteps, passphraseProblem, type LockStep } from '@/journal/lockRules'
import { NoPrfError, passkeysSupported } from '@/journal/passkeys'
import { messages } from '@/messages'
import { fieldLabel } from '@/ui/styles'

const m = messages.journalLock
const uid = useId()
const brain = useBrainStore()
const profile = useProfileStore()
const dialog = ref<InstanceType<typeof AppDialog> | null>(null)
const action = ref<LockAction | null>(null)
const step = ref<LockStep>('passphrase')
// Whether this device can make a passkey, checked when the window opens.
const canPasskey = ref(false)
const passphrase = ref('')
const repeat = ref('')
const tried = ref(false)
const busy = ref(false)
const error = ref('')
const recoveryKey = ref('')
const savedRecovery = ref(false)
const passkeyName = ref(m.passkeyNameDefault)
const doneNote = ref('')
// Held in memory only while this window is open, for the change I'm making.
let raw: JournalKeyBytes | null = null

// The screen after this one (null: the window closes).
const after = computed(() => (action.value ? nextStep(action.value, step.value, canPasskey.value) : null))
const problem = computed(() => passphraseProblem(passphrase.value, repeat.value))
// Shown once I've tried to go on, not while I'm still typing.
const shownProblem = computed(() => (tried.value ? problem.value : null))
const heading = computed(() => {
  switch (action.value) {
    case 'passphrase':
      return step.value === 'prove' ? m.proveHeading : m.newPassphraseHeading
    case 'recovery':
      return step.value === 'prove' ? m.proveHeading : m.recoveryHeading
    case 'passkey':
      return step.value === 'prove' ? m.proveHeading : m.addPasskey
    case 'off':
      return step.value === 'prove' ? m.proveHeading : m.turnOff
    case 'startOver':
      return step.value === 'recovery' ? m.recoveryHeading : step.value === 'passkey' ? m.passkeyHeading : m.startOver
    default:
      return step.value === 'recovery' ? m.recoveryHeading : step.value === 'passkey' ? m.passkeyHeading : m.title
  }
})

function open(next: LockAction) {
  reset()
  action.value = next
  canPasskey.value = passkeysSupported()
  step.value = lockSteps(next, canPasskey.value)[0]!
  dialog.value?.showModal()
}
function close() {
  dialog.value?.close()
}
function reset() {
  raw = null
  action.value = null
  passphrase.value = ''
  repeat.value = ''
  tried.value = false
  busy.value = false
  error.value = ''
  recoveryKey.value = ''
  savedRecovery.value = false
  passkeyName.value = m.passkeyNameDefault
  doneNote.value = ''
}

/** On to the next screen, or close the window after the last. `note` is what the done screen says. */
function advance(note = '') {
  const next = after.value
  if (!next) return close()
  if (next === 'done') {
    raw = null
    doneNote.value = note
  }
  step.value = next
}

async function onProved(key: JournalKeyBytes) {
  raw = key
  if (action.value === 'recovery') recoveryKey.value = await brain.newJournalRecoveryKey(key)
  advance()
}

async function savePassphrase() {
  tried.value = true
  if (problem.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action.value === 'passphrase') {
      await brain.changeJournalPassphrase(raw!, passphrase.value)
      advance(m.passphraseChanged)
    } else {
      const made = action.value === 'startOver' ? await brain.startJournalOver(passphrase.value) : await brain.lockJournal(passphrase.value)
      raw = made.raw
      recoveryKey.value = made.recoveryKey
      advance()
    }
  } catch {
    error.value = m.failed
  } finally {
    busy.value = false
    passphrase.value = ''
    repeat.value = ''
    tried.value = false
  }
}

function afterRecovery() {
  advance(m.lockedDone)
}

async function addPasskey() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await brain.addJournalPasskey(raw!, passkeyName.value, m.passkeyAccount(profile.shown?.display_name || m.passkeySite), m.passkeySite)
    advance(m.passkeyAdded)
  } catch (err) {
    if (err instanceof NoPrfError) error.value = m.noPrf
    else if ((err as { name?: string })?.name !== 'NotAllowedError') error.value = m.passkeyFailed
  } finally {
    busy.value = false
  }
}

async function turnOff() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await brain.unlockJournalForGood(raw!)
    advance()
  } catch {
    error.value = m.failed
  } finally {
    busy.value = false
  }
}

defineExpose({ open })
</script>
