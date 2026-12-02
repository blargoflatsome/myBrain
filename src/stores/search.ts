// The Search window (SPEC §5 Global search and tags): opens over whatever page I'm on, optionally already
// filtered (a tag from the Tags page, Important from the Dashboard's See all).
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SearchFilters } from '@/search/search'

export const useSearchStore = defineStore('search', () => {
  const isOpen = ref(false)
  /** Filters to start with when the window opens; read once by the window. */
  const startFilters = ref<Partial<SearchFilters> | null>(null)
  function open(start: Partial<SearchFilters> | null = null) {
    startFilters.value = start
    isOpen.value = true
  }
  function close() {
    isOpen.value = false
  }
  return { isOpen, startFilters, open, close }
})
