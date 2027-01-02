// SPEC §5 Account page, Page width: whether my pages fill the space beside the menu instead of sitting in a column.
// Only on this device: signing out forgets it.
import { computed, onScopeDispose, readonly, ref } from 'vue'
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

/** With the full width on, narrower screens than this give the side menu's room to the page. */
const MENU_FROM = 1024

/** SPEC §2 Navigation: whether the side menu shows; otherwise the bottom tabs do. */
export function useSideMenu() {
  const tablet = useWideScreen()
  const roomy = useWideScreen(MENU_FROM)
  const fills = usesFullWidth()
  return computed(() => tablet.value && (roomy.value || !fills.value))
}

/** The side menu's width and the header's height, in pixels (AppPage caps the page with the same header height). */
const MENU = 224
const HEADER = 61

/** SPEC §2 Columns: how many columns a filled page has room for in a window this size, up to three. */
export function columnsIn(width: number, height: number): 1 | 2 | 3 {
  const page = Math.min(width < MENU_FROM ? width : width - MENU, (height - HEADER) * 1.618)
  if (page >= 1136) return 3
  return page >= 768 ? 2 : 1
}

/** How many columns my pages have now: it follows the window's size, and it's always one with the full width off. */
export function useColumns() {
  const fills = usesFullWidth()
  const fit = ref(columnsIn(window.innerWidth, window.innerHeight))
  const update = () => (fit.value = columnsIn(window.innerWidth, window.innerHeight))
  window.addEventListener('resize', update)
  onScopeDispose(() => window.removeEventListener('resize', update))
  return computed(() => (fills.value ? fit.value : 1))
}

/** A page's parts in that many columns, each as tall as it needs (the page adds its own gap). Cards use `cardColumns`. */
export const rowColumns = { 1: 'flex flex-col', 2: 'grid grid-cols-2 items-start', 3: 'grid grid-cols-3 items-start' } as const

/** SPEC §2 Columns: a list's cards in that many columns, each as tall as the tallest in its row (the list adds its own gap). */
export const cardColumns = { 1: 'flex flex-col', 2: 'grid grid-cols-2', 3: 'grid grid-cols-3' } as const
