<template>
  <AppPage width="narrow" class="text-center">
    <h1 class="text-2xl font-bold">{{ m.linkHeading }}</h1>
    <p v-if="state === 'loading'" class="text-muted" role="status">{{ m.linkLoading }}</p>
    <template v-else-if="state === 'ready' && who">
      <img v-if="who.avatar_url" :src="who.avatar_url" alt="" class="mx-auto size-20 rounded-full" referrerpolicy="no-referrer">
      <p class="text-lg [overflow-wrap:anywhere]" data-testid="link-owner">{{ who.already_connected ? m.alreadyConnected(who.display_name) : m.connectWith(who.display_name) }}</p>
      <AppButton v-if="!who.already_connected" kind="primary" @click="connect">{{ m.connect }}</AppButton>
    </template>
    <p v-else-if="state === 'done'" role="status" data-testid="link-done">{{ m.accepted(name) }}</p>
    <p v-else role="alert" data-testid="link-problem">{{ problem || m.linkGone }}</p>
    <RouterLink to="/connections" class="text-accent-foreground underline">{{ m.heading }}</RouterLink>
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §10 Connections, part 2: someone opened my connect link; they see whose it is and tap Connect, which connects
// us straight away (I shared it). An expired, used or cancelled link says it no longer works.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { previewLink, useLink, type LinkOwner } from '@/connections/connections'
import { sayWhy } from '@/server/server'
import { messages } from '@/messages'

const m = messages.connections
const route = useRoute()
const token = String(route.params.token ?? '')
const state = ref<'loading' | 'ready' | 'done' | 'gone'>('loading')
const who = ref<LinkOwner | null>(null)
const name = ref('')
const problem = ref('')
onMounted(async () => {
  try {
    who.value = (await previewLink({ token }))[0] ?? null
  } catch (e) {
    problem.value = sayWhy(e, { offline: m.offline, limit: m.triesLimit, failed: m.failed })
  }
  state.value = who.value ? 'ready' : 'gone'
})
async function connect() {
  let result: string | null = null
  try {
    result = await useLink({ token })
  } catch (e) {
    // A link that stopped working answers nothing; only a limit or no connection is worth saying.
    problem.value = sayWhy(e, { offline: m.offline, limit: m.triesLimit, failed: '' })
  }
  if (!result) return (state.value = 'gone')
  name.value = result
  state.value = 'done'
}
</script>
