<template>
  <section class="flex flex-col gap-4 rounded-xl border border-line p-4" aria-labelledby="connected-assistants" data-testid="connected-assistants">
    <div>
      <h3 id="connected-assistants" class="font-semibold">{{ m.heading }}</h3>
      <p class="text-sm text-muted">{{ m.hint }}</p>
    </div>
    <ListFailed v-if="assistants.state.value === 'failed'" @retry="assistants.reload" />
    <p v-else-if="assistants.state.value === 'ready' && !assistants.value.value.length" class="text-sm text-muted">{{ m.none }}</p>
    <ul v-if="assistants.value.value.length" class="flex flex-col gap-2">
      <li v-for="a in assistants.value.value" :key="a.client_id" class="flex min-w-0 flex-wrap items-center justify-between gap-2" data-testid="connected-assistant">
        <span class="min-w-0 text-sm">
          <span class="block font-medium break-words">{{ a.client_name }}</span>
          <span class="block text-muted">{{ allowedLine(a) }}</span>
          <span class="block text-muted">{{ m.allowed(dayOfLabel(a.created_at)) }}</span>
        </span>
        <button type="button" :class="smallButton" :aria-label="m.disconnectLabel(a.client_name)" @click="ask(a)">{{ m.disconnect }}</button>
        <MoreOptions v-if="actions.state.value === 'ready'" class="w-full" :title="m.changesHeading(changesOf(a).length)" :summary="m.changesHint" test-id="assistant-changes">
          <p v-if="!changesOf(a).length" class="text-sm text-muted">{{ m.changesNone }}</p>
          <ul v-else class="flex flex-col gap-2 text-sm">
            <li v-for="(c, i) in changesOf(a)" :key="i" class="min-w-0" data-testid="assistant-change">
              <span class="block break-words">{{ c.summary }}</span>
              <span class="block text-muted">{{ momentLabel(c.created_at) }}</span>
            </li>
          </ul>
        </MoreOptions>
      </li>
    </ul>
    <ConnectClaude :start-open="assistants.state.value === 'ready' && !assistants.value.value.length" />
    <p v-if="failure" class="text-sm text-danger" role="alert">{{ failure }}</p>
    <p class="text-sm" role="status">{{ done }}</p>
    <ConfirmDialog
      ref="confirmDialog"
      :heading="m.confirmHeading(asking?.client_name ?? '')"
      :body="m.confirmBody(asking?.client_name ?? '')"
      :confirm-label="m.confirm"
      :keep-label="m.keep"
      @confirm="confirmDisconnect"
    />
  </section>
</template>

<script setup lang="ts">
// SPEC §10 Assistant connector: each assistant I've allowed, what it may do and when, and Disconnect. Disconnecting
// can't be undone (it has to connect again), so it asks first (SPEC §2 Confirm before impact).
import { ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ConnectClaude from '@/assistant/components/ConnectClaude.vue'
import ListFailed from '@/components/ListFailed.vue'
import MoreOptions from '@/components/MoreOptions.vue'
import { useServerList } from '@/server/useServerList'
import { disconnectAssistant, myAssistantActions, myAssistants, type AssistantAction, type ConnectedAssistant } from '@/assistant/assistants'
import { sayWhy } from '@/server/server'
import { dayOfLabel, momentLabel } from '@/ui/dates'
import { messages } from '@/messages'
import { smallButton } from '@/ui/styles'

const m = messages.connectedAssistants
const assistants = useServerList(myAssistants, [] as ConnectedAssistant[])
// What each assistant changed, under it (SPEC §10 Rules); a list that couldn't load just leaves this out.
const actions = useServerList(myAssistantActions, [] as AssistantAction[])
const changesOf = (a: ConnectedAssistant) => actions.value.value.filter((c) => c.client_id === a.client_id)
const confirmDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const asking = ref<ConnectedAssistant | null>(null)
const failure = ref('')
const done = ref('')

function allowedLine(a: ConnectedAssistant): string {
  const can = [m.canSee, a.can_write && m.canWrite, a.can_delete && m.canDelete].filter(Boolean) as string[]
  return can.length === 1 ? can[0]! : `${can.slice(0, -1).join(', ')} and ${can[can.length - 1]}`
}

function ask(a: ConnectedAssistant) {
  failure.value = ''
  done.value = ''
  asking.value = a
  confirmDialog.value?.open()
}

async function confirmDisconnect() {
  const a = asking.value
  confirmDialog.value?.close()
  if (!a) return
  try {
    await disconnectAssistant(a.client_id)
  } catch (err) {
    failure.value = sayWhy(err, { offline: m.offline, limit: m.failed, failed: m.failed })
    return
  }
  assistants.value.value = assistants.value.value.filter((x) => x.client_id !== a.client_id)
  done.value = m.disconnected(a.client_name)
}
</script>
