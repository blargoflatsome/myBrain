import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDashboardStore } from '@/stores/dashboard'
import { useProfileStore, type Profile } from '@/stores/profile'
import { useAuthStore } from '@/stores/auth'
import { showWidget, type DashboardLayout } from '@/dashboard/widgets'

let saved: DashboardLayout | null

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  saved = [{ id: 'favorites', hidden: true }]
  const profile = useProfileStore()
  // My profile on the server, and a save that can't reach it (offline).
  profile.load = async () => ({ dashboard_layout: saved }) as Profile
  profile.update = async () => 'offline'
  useAuthStore().session = { user: { id: 'u1' } } as never
})

describe('SPEC §5 Dashboard, Widgets: my layout follows me, and a change made here is never undone by an old copy', () => {
  it('takes my profile’s layout once; a change made offline stays when I come back to the Dashboard', async () => {
    const store = useDashboardStore()
    await store.load()
    expect(store.isShown('favorites')).toBe(false)
    await store.set(showWidget(store.layout, 'trophies', false))
    await store.load()
    expect(store.isShown('trophies')).toBe(false)
  })

  it('someone else signing in starts from this device’s copy, not the last person’s layout', async () => {
    const store = useDashboardStore()
    await store.load()
    await store.set(showWidget(store.layout, 'trophies', false))
    localStorage.clear() // sign-out clears what this device kept
    saved = null
    useAuthStore().session = { user: { id: 'u2' } } as never
    await store.load()
    expect(store.isShown('trophies')).toBe(true)
  })
})
