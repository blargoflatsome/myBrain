<template>
  <MoreOptions v-if="clientId" :title="m.connectHeading" :summary="m.connectHint" :start-open="startOpen" test-id="connect-claude">
    <dl class="flex flex-col gap-3 text-sm">
      <div v-for="item in items" :key="item.label" class="flex min-w-0 flex-col gap-1">
        <dt class="font-medium">{{ item.label }}</dt>
        <dd class="flex min-w-0 flex-wrap items-center gap-2">
          <code class="min-w-0 break-all" :data-testid="item.testId">{{ item.value }}</code>
          <button type="button" :class="smallButton" :aria-label="m.copyLabel(item.name)" @click="copy(item)">{{ m.copy }}</button>
        </dd>
      </div>
    </dl>
    <p class="text-sm" role="status">{{ status }}</p>
  </MoreOptions>
</template>

<script setup lang="ts">
// SPEC §10 Assistant connector, How anyone connects their own Claude: the connector's address and Claude's client id
// (public: Claude is a public client with no secret), each with Copy. Not shown when this copy has no client id set.
import { ref } from 'vue'
import MoreOptions from '@/components/MoreOptions.vue'
import { messages } from '@/messages'
import { smallButton } from '@/ui/styles'

defineProps<{ startOpen?: boolean }>()

const m = messages.connectedAssistants
const clientId = import.meta.env.VITE_CLAUDE_CLIENT_ID ?? ''
const items = [
  { label: m.address, name: m.addressName, value: `${location.origin}/mcp`, testId: 'connector-address' },
  { label: m.clientId, name: m.clientIdName, value: clientId, testId: 'connector-client-id' },
]
const status = ref('')

async function copy(item: (typeof items)[number]) {
  try {
    await navigator.clipboard.writeText(item.value)
    status.value = m.copied(item.name)
  } catch {
    status.value = m.copyFailed
  }
}
</script>
