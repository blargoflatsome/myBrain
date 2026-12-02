// SPEC §5 Dashboard, Widgets: my Dashboard layout. Kept on this device (so it shows at once and works offline) and
// saved to my profile, so it follows me to my other devices; my profile's copy wins when it loads.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { normalLayout, type DashboardLayout, type WidgetId } from '@/dashboard/widgets'
import { readJson, writeJson } from '@/ui/storage'
import { useProfileStore } from '@/stores/profile'

const KEY = 'my-brain:dashboard-layout'

export const useDashboardStore = defineStore('dashboard', () => {
  const layout = ref<DashboardLayout>(normalLayout(readJson(KEY)))
  const isShown = (id: WidgetId) => !layout.value.find((p) => p.id === id)?.hidden
  const hiddenCount = computed(() => layout.value.filter((p) => p.hidden).length)

  /** Take my profile's layout, once it has loaded (another device may have changed it). */
  async function load() {
    const profile = await useProfileStore().load()
    if (!profile?.dashboard_layout) return
    layout.value = normalLayout(profile.dashboard_layout)
    writeJson(KEY, layout.value)
  }

  /** Use a new layout here at once, and save it to my profile (offline, it stays on this device). */
  async function set(next: DashboardLayout) {
    layout.value = next
    writeJson(KEY, next)
    await useProfileStore().update({ dashboard_layout: next })
  }

  return { layout, isShown, hiddenCount, load, set }
})
