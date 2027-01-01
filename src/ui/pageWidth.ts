// SPEC §5 Account page, Page width: whether my pages fill the space beside the menu instead of sitting in a column.
// Only on this device: signing out forgets it.
import { computed, readonly, ref } from 'vue'
import { useWideScreen } from '@/composables/useWideScreen'
import { readKey, writeKey } from '@/ui/storage'

const KEY = 'my-brain:full-width'
const full = ref(false)

/** Whether this device's pages use the full width, off until I turn it on. Read again each time a page opens. */
export function usesFullWidth() {
  full.value = readKey(KEY) === '1'
  return readonly(full)
}

/** Uses the full width on this device, or goes back to the column; the page I'm on changes at once. */
export function setFullWidth(on: boolean): void {
  writeKey(KEY, on ? '1' : null)
  full.value = on
}

/** SPEC §2 Two columns: the full width is on and the screen has room for two columns beside the menu. */
export function useTwoColumns() {
  const wide = useWideScreen(1024)
  const fills = usesFullWidth()
  return computed(() => fills.value && wide.value)
}
