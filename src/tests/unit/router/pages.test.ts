// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/index'
import { NOT_CHECKED, PAGES } from '../../e2e/support/pages'

it('SPEC §2, §8: every route is in the list of pages the whole-app checks open, or says why not', () => {
  const router = createRouter({ history: createMemoryHistory(), routes })
  // The TV page is its own app, so here it would look like Page not found.
  const checked = PAGES.filter((p) => p.path !== '/tv/').map((p) => router.resolve(p.path).matched[0]!.path)
  const missing = routes.filter((r) => !r.redirect && !checked.includes(r.path)).map((r) => r.path)
  expect(missing).toEqual(Object.keys(NOT_CHECKED))
})
