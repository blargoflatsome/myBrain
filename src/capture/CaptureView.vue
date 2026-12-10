<template>
  <AppPage>
    <CaptureForm :shared-input="shared || undefined" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §3/§5: the Capture page, for the home-screen shortcut and text shared from other apps (Web Share Target).
// Everywhere else in the app, Capture opens as a window over the current page (CaptureDialog).
import AppPage from '@/components/AppPage.vue'
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CaptureForm from '@/capture/components/CaptureForm.vue'
import { sharedText } from '@/capture/capture'

const route = useRoute()
const router = useRouter()
const shared = sharedText(route.query)
onMounted(async () => {
  if (Object.keys(route.query).length) await router.replace({ query: {} })
})
</script>
