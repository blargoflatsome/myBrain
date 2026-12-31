import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Nothing is wider than the page (or the window or list given), so it never scrolls sideways (WCAG 1.4.10). Waits two
 * frames first, so a size just set has been laid out. A failure names what sticks out.
 */
export async function expectNoSidewaysScroll(target: Page | Locator, what = 'This') {
  const box = 'goto' in target ? target.locator('html') : target
  const { overflow, culprits } = await box.evaluate(async (el) => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    const edge = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth
    const culprits = [...el.querySelectorAll('*')]
      .map((e) => ({ e, right: e.getBoundingClientRect().right }))
      .filter(({ right }) => right > edge + 1)
      .sort((a, b) => b.right - a.right) // widest first; equal ones stay in page order
      .slice(0, 4)
      .map(({ e }) => `<${e.tagName.toLowerCase()} class="${(e.getAttribute('class') ?? '').slice(0, 80)}"> ${(e.textContent ?? '').slice(0, 40)}`)
    // eslint-disable-next-line no-restricted-syntax -- the one place that measures it
    return { overflow: el.scrollWidth - el.clientWidth, culprits }
  })
  expect(overflow, `${what} scrolls sideways because of: ${culprits.join(' | ')}`).toBeLessThanOrEqual(0)
}
