// SPEC §5 Dashboard, Widgets: my Dashboard layout. Kept on this device (so it shows at once and works offline) and
// saved to my profile, so it follows me to my other devices. While it's the default it's saved as null, so it follows
// the default when that changes. My profile's copy is taken once per signed-in visit,
// and never over a change made on this device that hasn't reached my profile yet (offline, it's sent next visit).
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { normalLayout, savedLayout, type DashboardLayout, type WidgetId } from '@/dashboard/widgets'
import { readJson, readKey, writeJson, writeKey } from '@/ui/storage'
import { useProfileStore } from '@/stores/profile'
import { useAuthStore } from '@/stores/auth'

const KEY = 'my-brain:dashboard-layout'
/** Set while this device's layout hasn't reached my profile (cleared at sign-out with the layout). */
const UNSAVED = 'my-brain:dashboard-layout-unsaved'

export const useDashboardStore = defineStore('dashboard', () => {
  const layout = ref<DashboardLayout>(normalLayout(readJson(KEY)))
  const isShown = (id: WidgetId) => !layout.value.find((p) => p.id === id)?.hidden
  const hiddenCount = computed(() => layout.value.filter((p) => p.hidden).length)
  /** Whose layout is in hand. */
  let loadedFor: string | null = null
  /** Saves go one at a time, each sending the newest layout, so an older one never lands last. */
  let saving: Promise<void> = Promise.resolve()

  function save(): Promise<void> {
    saving = saving.then(async () => {
      if (readKey(UNSAVED) !== '1') return
      const sent = layout.value
      const why = await useProfileStore().update({ dashboard_layout: savedLayout(sent) })
      if (!why && layout.value === sent) writeKey(UNSAVED, null)
    })
    return saving
  }

  /** Take my profile's layout once per signed-in visit (another device may have changed it). */
  async function load() {
    const uid = useAuthStore().user?.id ?? null
    if (uid === loadedFor) return
    // Someone else signed in: start from what this device keeps (cleared at sign-out), not the last person's.
    loadedFor = uid
    layout.value = normalLayout(readJson(KEY))
    if (readKey(UNSAVED) === '1') return save()
    const profile = await useProfileStore().load()
    if (!profile || readKey(UNSAVED) === '1' || loadedFor !== uid) return
    // None saved: I never changed it, so it follows the default.
    layout.value = normalLayout(profile.dashboard_layout)
    writeJson(KEY, savedLayout(layout.value))
  }

  /** Use a new layout here at once, and save it to my profile (offline, it stays on this device until next visit). */
  async function set(next: DashboardLayout) {
    layout.value = next
    writeJson(KEY, savedLayout(next))
    writeKey(UNSAVED, '1')
    await save()
  }

  return { layout, isShown, hiddenCount, load, set }
})
