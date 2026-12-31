import type { Page } from '@playwright/test'

/** Collects everything the Content Security Policy blocks on this page from now on (SPEC §8). */
export function watchCsp(page: Page) {
  const violations: string[] = []
  page.on('console', (entry) => {
    if (entry.type() === 'error' && /Content Security Policy/i.test(entry.text())) violations.push(entry.text())
  })
  return violations
}
