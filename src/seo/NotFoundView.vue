<template>
  <AppPage width="narrow">
    <div class="flex flex-col gap-2">
      <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
      <p class="text-muted">{{ m.body }}</p>
    </div>
    <AppButton to="/" kind="primary" class="self-start">{{ m.home }}</AppButton>
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §8 Search listing and 404s: an address the app doesn't have (Netlify answers it with status 404).
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { messages } from '@/messages'

const m = messages.notFound
</script>
