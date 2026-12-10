<template>
  <main class="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pt-8 pb-28 [overflow-wrap:anywhere] md:px-8" data-testid="assistant-consent">
    <template v-if="request?.ask">
      <PageHeading :heading="m.heading(name)" :intro="m.intro" />
      <div class="flex flex-col gap-2">
        <p class="text-sm" data-testid="consent-site">{{ request.site ? m.sendsBack(request.site) : m.noSite }}</p>
        <p v-if="!known" class="rounded-xl border border-line px-4 py-3 text-sm" data-testid="consent-unknown-site">{{ m.unknownSite }}</p>
      </div>
      <form class="flex flex-col gap-5" aria-labelledby="consent-choices" @submit.prevent="onAllow">
        <fieldset class="flex min-w-0 flex-col gap-1 rounded-xl border border-line px-4 py-3">
          <legend id="consent-choices" class="px-1 font-semibold">{{ m.legend(name) }}</legend>
          <label class="flex min-h-11 items-center gap-3">
            <input type="checkbox" :class="checkbox" checked disabled name="see" data-testid="consent-see">
            <span>{{ m.see }} <span class="text-sm text-muted">{{ m.seeAlways }}</span></span>
          </label>
          <label class="flex min-h-11 items-center gap-3">
            <input v-model="choice.canWrite" type="checkbox" :class="checkbox" name="write" data-testid="consent-write">
            <span>{{ m.write }}</span>
          </label>
          <label class="flex min-h-11 items-center gap-3">
            <input v-model="choice.canDelete" type="checkbox" :class="checkbox" name="delete" data-testid="consent-delete">
            <span>{{ m.delete }}</span>
          </label>
        </fieldset>
        <p class="text-sm text-muted">{{ m.later }}</p>
        <div class="flex flex-wrap gap-3">
          <AppButton kind="primary" type="submit" :disabled="busy" data-testid="consent-allow">{{ m.allow }}</AppButton>
          <AppButton kind="secondary" :disabled="busy" data-testid="consent-deny" @click="onDeny">{{ m.deny }}</AppButton>
        </div>
      </form>
    </template>
    <PageHeading v-else-if="failure" :heading="m.failedHeading" />
    <p v-else class="text-muted" role="status">{{ m.loading }}</p>
    <p v-if="failure" class="text-sm text-danger" role="alert" data-testid="consent-failed">{{ failure }}</p>
  </main>
</template>

<script setup lang="ts">
// SPEC §10 Assistant connector, the consent page: names the assistant, asks what it may do (See my things always,
// Add and change on, Delete off), and which site it sends me back to (with a warning for an unknown one); then Allow or
// Deny sends the browser back to the assistant.
import AppButton from '@/components/AppButton.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import PageHeading from '@/components/PageHeading.vue'
import { allow, deny, loadConsent, DEFAULT_CHOICE, type ConsentRequest } from '@/assistant/consent'
import { isKnownSite } from '@/assistant/knownSites'
import { sayWhy } from '@/server/server'
import { messages } from '@/messages'
import { checkbox } from '@/ui/styles'

const m = messages.assistantConsent
const authorizationId = String(useRoute().query.authorization_id ?? '')
const request = ref<ConsentRequest | null>(null)
const choice = reactive({ ...DEFAULT_CHOICE })
const busy = ref(false)
const failure = ref('')
const name = computed(() => (request.value?.ask && request.value.clientName) || m.unnamed)
// SPEC §10 The consent page: an app that sends me anywhere but a known assistant gets the warning.
const known = computed(() => !!request.value?.ask && isKnownSite(request.value.site))

const why = (err: unknown) => sayWhy(err, { offline: m.offline, limit: m.failed, failed: m.failed })

onMounted(async () => {
  if (!authorizationId) return void (failure.value = m.noRequest)
  try {
    const found = await loadConsent(authorizationId)
    if (!found.ask) return window.location.assign(found.redirectUrl)
    request.value = found
  } catch (err) {
    failure.value = why(err)
  }
})

async function decide(run: () => Promise<string>) {
  failure.value = ''
  busy.value = true
  try {
    // Stays busy while the browser leaves, so a second press can't send a second answer.
    window.location.assign(await run())
  } catch (err) {
    failure.value = why(err)
    busy.value = false
  }
}

function onAllow() {
  const r = request.value
  if (!r?.ask) return
  void decide(() => allow(authorizationId, r, { ...choice }))
}

const onDeny = () => decide(() => deny(authorizationId))
</script>
