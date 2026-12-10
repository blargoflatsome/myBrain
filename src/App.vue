<template>
  <div class="min-h-dvh bg-bg text-ink md:flex">
    <!-- Keyboard users can jump past the menu (WCAG 2.4.1). -->
    <a
      v-if="showChrome"
      href="#content"
      class="sr-only z-[60] rounded-xl bg-accent px-4 py-3 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      @click.prevent="skipToContent"
    >{{ messages.skipToContent }}</a>
    <p class="sr-only" aria-live="polite" data-testid="page-announcement">{{ pageAnnouncement }}</p>
    <!-- SPEC §2 Navigation: on wide screens, the side menu (the four main places, then More). Phones use the bottom tabs. -->
    <div v-if="showChrome && wide" class="sticky top-0 h-dvh w-56 shrink-0 border-r border-line bg-bg">
      <nav :aria-label="messages.nav.label" class="flex h-full flex-col overflow-y-auto px-3 pt-4 pb-[env(safe-area-inset-bottom)]">
        <RouterLink to="/" class="mb-4 px-3 text-lg font-bold">{{ messages.appName }}</RouterLink>
        <AppButton
          kind="bare"
          class="mb-2 flex min-h-12 items-center gap-2 rounded-xl border border-line px-3 text-base text-muted hover:bg-surface"
          @click="searchWindow.open()"
        >
          <AppIcon name="search" />{{ messages.nav.search }}
        </AppButton>
        <ul class="flex flex-col gap-1">
          <li v-for="item in MAIN_NAV" :key="item.to">
            <RouterLink :to="item.to" class="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base text-muted hover:bg-surface" active-class="!bg-surface !text-ink font-semibold">
              <AppIcon :name="item.icon" size="size-5" />{{ item.label }}
            </RouterLink>
          </li>
        </ul>
        <AppButton
          kind="bare"
          class="mt-1 flex min-h-12 items-center justify-between rounded-xl px-3 text-base text-muted hover:bg-surface"
          :aria-expanded="moreOpen"
          aria-controls="nav-more"
          data-testid="nav-more"
          @click="toggleMore"
        >
          <span>{{ messages.nav.more }}</span>
          <span class="flex items-center gap-2">
            <span v-if="inboxCount && !moreOpen" class="rounded-full bg-accent px-2 text-xs text-accent-ink" aria-hidden="true">{{ inboxCount }}</span>
            <AppIcon :name="moreOpen ? 'chevronUp' : 'chevronDown'" />
          </span>
        </AppButton>
        <ul v-show="moreOpen" id="nav-more" class="flex flex-col gap-1 pl-2">
          <li v-for="item in MORE_NAV" :key="item.to">
            <RouterLink :to="item.to" class="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base text-muted hover:bg-surface" exact-active-class="!bg-surface !text-ink font-semibold">
              <AppIcon :name="item.icon" size="size-5" /><span class="flex-1">{{ item.label }}</span>
              <span v-if="item.to === '/orphans' && inboxCount" class="rounded-full bg-accent px-2 text-xs text-accent-ink" data-testid="inbox-count">{{ inboxCount }}</span>
            </RouterLink>
          </li>
        </ul>
      </nav>
    </div>

    <div class="flex min-h-dvh min-w-0 flex-1 flex-col">
      <AlertBanner v-if="showChrome" />
      <!-- SPEC §2 Header: Account, Focus timer, alerts bell, Sign out and sync status (plus My Brain and Search on phones). -->
      <AppHeader v-if="showChrome" :wide="wide" @focus="openFocus" />

      <!-- On phones, room for the bottom tabs so nothing is hidden behind them. -->
      <div id="content" class="flex flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <RouterView class="flex-1" />
        <AppFooter :tips="showChrome && route.name !== 'help'" />
      </div>
    </div>

    <!-- SPEC §5: a persistent button to capture from anywhere in the app. It opens over the current page. -->
    <AppButton
      v-if="showChrome && route.name !== 'capture'"
      kind="bare"
      class="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex min-h-14 md:bottom-[max(1rem,env(safe-area-inset-bottom))] items-center rounded-full bg-accent px-6 text-lg font-semibold text-accent-ink shadow-lg"
      :class="{ 'capture-pulse': pulsing }"
      data-testid="capture-button"
      :data-pulsing="pulsing || undefined"
      @click="capture.open()"
    >
      + {{ messages.capture.openButton }}
    </AppButton>
    <BottomTabs v-if="showChrome" :inbox-count="inboxCount" />
    <CaptureDialog v-if="showChrome" />
    <SearchDialog v-if="showChrome" />

    <!-- SPEC §5: full-screen reminder for due priority habits and tasks, on every screen. -->
    <PriorityReminder v-if="showChrome" />
    <FocusTimer v-if="showChrome" />
    <BreatheWindow v-if="showChrome" />
    <CelebrationLayer v-if="showChrome" />
  </div>
</template>

<script setup lang="ts">
import { useRows } from '@/sync/useRows'
import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import { computed, ref, watch } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import AppFooter from '@/components/AppFooter.vue'
import AlertBanner from '@/notifications/components/AlertBanner.vue'
import BottomTabs from '@/components/BottomTabs.vue'
import { MAIN_NAV, MORE_NAV, inMore } from '@/ui/nav'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import PriorityReminder from '@/reminders/components/PriorityReminder.vue'
import FocusTimer from '@/focus/components/FocusTimer.vue'
import BreatheWindow from '@/breathe/components/BreatheWindow.vue'
import CelebrationLayer from '@/celebrate/components/CelebrationLayer.vue'
import { useCelebrateStore } from '@/stores/celebrate'
import { useFocusStore } from '@/stores/focus'
import CaptureDialog from '@/capture/components/CaptureDialog.vue'
import SearchDialog from '@/search/components/SearchDialog.vue'
import { useSearchStore } from '@/stores/search'
import { useCaptureStore } from '@/stores/capture'
import { useAuthStore } from '@/stores/auth'
import { useSessionStore } from '@/stores/session'
import { messages } from '@/messages'
import { useWideScreen } from '@/composables/useWideScreen'
import { useCheersStore } from '@/stores/cheers'
import { readKey, writeKey } from '@/ui/storage'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const capture = useCaptureStore()
const searchWindow = useSearchStore()
const celebrate = useCelebrateStore()
celebrate.start()
// SPEC §5 Cheers: the quiet "Share it in Cheers?" offer listens for finished things.
useCheersStore().start()

// SPEC §5 Celebrations: after a capture is saved, the Capture button gives one soft pulse (once its window is closed,
// so it can be seen).
const pulsing = ref(false)
let pulseDue = false
function pulse() {
  pulseDue = false
  if (celebrate.level === 'off') return
  pulsing.value = false
  requestAnimationFrame(() => (pulsing.value = true))
  setTimeout(() => (pulsing.value = false), 900)
}
watch(() => celebrate.captureSaved, () => (capture.isOpen ? (pulseDue = true) : pulse()))
watch(() => capture.isOpen, (open) => !open && pulseDue && pulse())

// SPEC §8: the session store opens my data on sign-in and closes it on sign-out.
const session = useSessionStore()
session.begin()
// SPEC §5 Accounts: the phone number is asked for once, right after sign-in (skipped when offline).
watch(
  () => session.needsPhone,
  async (needed) => {
    if (!needed) return
    await router.isReady()
    if (route.meta.public || route.name === 'welcome') return
    void router.replace({ name: 'welcome', query: { next: route.fullPath } })
  },
)

const orphans = useRows('inbox')
const inboxCount = computed(() => orphans.value.length)

// The signed-out home page (SPEC §5 Home page) has its own top bar, like the other public pages.
// Nothing until the first page is worked out (route.matched is empty before that): a tap on the header in that gap
// (Search, say) would be undone when the router's first navigation lands.
const showChrome = computed(() => route.matched.length > 0 && !route.meta.public && !(route.meta.landing && !auth.isSignedIn))

// SPEC §5 Focus timer: starts (or reopens) the full-screen timer.
const focus = useFocusStore()
function openFocus() {
  focus.open()
}

// Wide screens: More opens or closes the rest of the menu; remembered on this device, and open on its own pages.
const wide = useWideScreen()
const MORE_KEY = 'my-brain:nav-more'
const moreOpen = ref(readKey(MORE_KEY) === 'open' || inMore(route.path))
function toggleMore() {
  moreOpen.value = !moreOpen.value
  writeKey(MORE_KEY, moreOpen.value ? 'open' : 'closed')
}
watch(
  () => route.path,
  (path) => {
    if (inMore(path)) moreOpen.value = true
  },
)

// Screen readers hear the new page's name after moving to another page (WCAG 4.1.3), without moving focus.
const pageAnnouncement = ref('')
watch(
  () => route.name,
  (name, old) => {
    if (old !== undefined) pageAnnouncement.value = messages.pageTitles[String(name)] ?? ''
  },
)
function skipToContent() {
  const target = document.querySelector<HTMLElement>('#content h1') ?? document.getElementById('content')
  if (!target) return
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus()
}
</script>
