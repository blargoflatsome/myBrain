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

/** SPEC §2 Columns: how many fit beside the menu with the full width on, up to three; always one with it off. */
export function useColumns() {
  const two = useWideScreen(1024)
  const three = useWideScreen(1360)
  const fills = usesFullWidth()
  return computed<1 | 2 | 3>(() => (!fills.value || !two.value ? 1 : three.value ? 3 : 2))
}

/** A list's rows in that many columns (the list adds its own gap). */
export const rowColumns = { 1: 'flex flex-col', 2: 'grid grid-cols-2 items-start', 3: 'grid grid-cols-3 items-start' } as const
