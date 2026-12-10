<template>
  <main class="mx-auto w-full max-w-6xl px-5 pt-8 pb-28 md:px-8 lg:grid lg:grid-cols-[minmax(0,48rem)_14rem] lg:justify-between lg:gap-10">
    <!-- Wide screens: the topics stay in view on the right, clear of the header and the Capture button (WCAG 2.4.11).
         First in the page so keyboard users reach it before the topics. -->
    <nav
      id="help-topics"
      :aria-label="m.topicsLabel"
      class="sticky top-20 hidden max-h-[calc(100dvh-11rem)] self-start overflow-y-auto lg:col-start-2 lg:row-start-1 lg:block"
      data-testid="help-side-menu"
    >
      <HelpTopicLinks :topics="m.topics" :current="current" @choose="jump" />
    </nav>

    <div class="flex min-w-0 flex-col gap-8 lg:col-start-1 lg:row-start-1">
      <PageHeading :heading="m.heading" :intro="m.intro" />

      <!-- Narrow screens: a Topics button pinned under the header opens the list in a window. -->
      <div class="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-[5] -mx-5 border-b border-line bg-bg/90 px-5 py-2 backdrop-blur md:-mx-8 md:px-8 lg:hidden">
        <AppButton
          kind="bare"
          class="flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 font-medium hover:bg-surface"
          aria-haspopup="dialog"
          data-testid="help-topics-button"
          @click="openTopics"
        >
          <AppIcon name="list" size="size-5" />{{ m.topicsLabel }}
        </AppButton>
      </div>

      <!-- The section's scroll margin keeps its top clear of the pinned Topics bar on narrow screens (WCAG 2.4.11). -->
      <section
        v-for="t in m.topics"
        :id="t.id"
        :key="t.id"
        ref="sections"
        class="flex scroll-mt-16 flex-col gap-4 border-t border-line pt-8 md:flex-row md:items-start md:gap-8 lg:scroll-mt-4"
        :aria-labelledby="`${t.id}-heading`"
        tabindex="-1"
        data-testid="help-topic"
      >
        <AppScreenshot :name="`help-${t.id}`" :alt="t.alt" class="mx-auto md:mx-0 md:w-56 md:shrink-0" />
        <div class="flex flex-col gap-3">
          <h2 :id="`${t.id}-heading`" class="text-xl font-bold">{{ t.title }}</h2>
          <p class="text-lg">{{ t.what }}</p>
          <ol class="flex flex-col gap-2">
            <li v-for="(step, i) in t.steps" :key="step" class="flex items-start gap-3">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-ink" aria-hidden="true">{{ i + 1 }}</span>
              <span class="pt-0.5">{{ step }}</span>
            </li>
          </ol>
        </div>
      </section>
    </div>

    <AppDialog ref="topicsWindow" aria-labelledby="help-topics-window-heading" data-testid="help-topics-window">
      <div class="flex max-h-[calc(100dvh-4rem)] flex-col gap-3 overflow-y-auto p-5">
        <h2 id="help-topics-window-heading" class="pr-10 text-lg font-bold">{{ m.topicsLabel }}</h2>
        <HelpTopicLinks :topics="m.topics" :current="current" @choose="chooseFromWindow" />
      </div>
      <CloseX @click="topicsWindow?.close()" />
    </AppDialog>
  </main>
</template>

<script setup lang="ts">
// SPEC §5 Help: one short section per topic (a line on what it's for, a picture with what to tap, at most three
// steps), written for short attention spans. The topic links stay in view: a side menu on wide screens (1024 px and
// up), a pinned Topics button that opens them in a window on narrower ones.
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { messages } from '@/messages'
import AppIcon from '@/components/AppIcon.vue'
import AppScreenshot from '@/components/AppScreenshot.vue'
import CloseX from '@/components/CloseX.vue'
import PageHeading from '@/components/PageHeading.vue'
import HelpTopicLinks from './components/HelpTopicLinks.vue'

const m = messages.help
const topicsWindow = useTemplateRef<InstanceType<typeof AppDialog>>('topicsWindow')
const sections = useTemplateRef<HTMLElement[]>('sections')
/** The topic being read, marked in the menu. */
const current = ref<string | null>(null)

function openTopics() {
  topicsWindow.value?.showModal()
}

/** Scroll to a topic and move focus there, so keyboard and screen reader users land on it too (WCAG 2.4.3). */
function jump(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  current.value = id
  picked = true
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  target.focus({ preventScroll: true })
  history.replaceState(history.state, '', `#${id}`)
}

/** A topic picked in the window: the window closes and focus goes to the topic, not back to the Topics button. */
function chooseFromWindow(id: string) {
  topicsWindow.value?.close()
  jump(id)
}

// The topic crossing a band near the top of the screen is the one being read; at the bottom of the page it's the last
// one, which may be too short to reach the band. A topic just picked stays marked until I scroll myself, so the jump's
// own scrolling doesn't mark the topics it passes. (CSS scroll-target-group would do this on its own, but Safari and
// Firefox don't have it yet.)
let observer: IntersectionObserver | null = null
let picked = false
const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
function markAtBottom() {
  if (!picked && atBottom()) current.value = m.topics.at(-1)!.id
}
function scrolledMyself() {
  picked = false
}
const myScrolling = ['wheel', 'touchstart', 'keydown'] as const
const route = useRoute()
onMounted(async () => {
  observer = new IntersectionObserver(
    (entries) => {
      const seen = entries.filter((e) => e.isIntersecting).at(-1)
      if (picked) return
      if (seen) current.value = seen.target.id
      markAtBottom()
    },
    { rootMargin: '-20% 0px -70% 0px' },
  )
  for (const s of sections.value ?? []) observer.observe(s)
  window.addEventListener('scroll', markAtBottom, { passive: true })
  for (const e of myScrolling) window.addEventListener(e, scrolledMyself, { passive: true })
  // Opened at a topic (a footer tip's More in Help, SPEC §5 Tips in the footer): go straight to it.
  const id = route.hash.slice(1)
  if (!id) return
  await nextTick()
  jump(decodeURIComponent(id))
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('scroll', markAtBottom)
  for (const e of myScrolling) window.removeEventListener(e, scrolledMyself)
})
</script>
