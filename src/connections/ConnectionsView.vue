<template>
  <AppPage>
    <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
    <p class="text-sm text-muted">{{ m.intro }}</p>
    <ConnectionsPanel />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §10 Connections: the Connections page (More menu, notification taps, the Contacts window). Its content is the
// shared ConnectionsPanel, also shown in Account › People.
import AppPage from '@/components/AppPage.vue'
import ConnectionsPanel from '@/connections/components/ConnectionsPanel.vue'
import { messages } from '@/messages'

const m = messages.connections
</script>
