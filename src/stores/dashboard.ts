// SPEC §5 Dashboard, Widgets: my Dashboard layout. Kept on this device (so it shows at once and works offline) and
// saved to my profile, so it follows me to my other devices. My profile's copy is taken once per signed-in visit,
// and never over a change I've made on this device since.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { normalLayout, type DashboardLayout, type WidgetId } from '@/dashboard/widgets'
import { readJson, writeJson } from '@/ui/storage'
import { useProfileStore } from '@/stores/profile'
import { useAuthStore } from '@/stores/auth'

const KEY = 'my-brain:dashboard-layout'

export const useDashboardStore = defineStore('dashboard', () => {
  const layout = ref<DashboardLayout>(normalLayout(readJson(KEY)))
  const isShown = (id: WidgetId) => !layout.value.find((p) => p.id === id)?.hidden
  const hiddenCount = computed(() => layout.value.filter((p) => p.hidden).length)
  /** Whose layout is in hand, and whether I've changed it here since. */
  let loadedFor: string | null = null
  let changedHere = false

  /** Take my profile's layout once per signed-in visit (another device may have changed it). */
  async function load() {
    const uid = useAuthStore().user?.id ?? null
    if (uid === loadedFor) return
    // Someone else signed in: start from what this device keeps (cleared at sign-out), not the last person's.
    loadedFor = uid
    changedHere = false
    layout.value = normalLayout(readJson(KEY))
    const profile = await useProfileStore().load()
    if (!profile?.dashboard_layout || changedHere || loadedFor !== uid) return
    layout.value = normalLayout(profile.dashboard_layout)
    writeJson(KEY, layout.value)
  }

  /** Use a new layout here at once, and save it to my profile (offline, it stays on this device). */
  async function set(next: DashboardLayout) {
    changedHere = true
    layout.value = next
    writeJson(KEY, next)
    await useProfileStore().update({ dashboard_layout: next })
  }

  return { layout, isShown, hiddenCount, load, set }
})
