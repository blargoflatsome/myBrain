import { expect, type Page } from '@playwright/test'
import { messages as msg } from '../../../messages'

/** The main navigation that's showing: the bottom tabs on a phone, the side menu on a wider screen. */
export const mainNav = (page: Page) => page.locator('nav[aria-label="Main"]:visible')

/** A file's `open(page, path, time)`: the clock starts at `now`, on `home`, unless a test says otherwise. */
export const openAt = (now: Date, home = '/') => async (page: Page, path = home, time = now) => {
  await page.clock.install({ time })
  await page.goto(path)
}

/** Open Search from the header or the menu, whichever this screen size shows. Gives back its window. */
export async function openSearch(page: Page) {
  const header = page.getByRole('banner').getByRole('button', { name: msg.nav.search })
  if (await header.isVisible()) await header.click()
  else await page.getByRole('navigation', { name: msg.nav.label }).getByRole('button', { name: msg.nav.search }).click()
  return page.getByRole('dialog', { name: msg.nav.search })
}

/** I'm on this page. Matches the path alone, so `/welcome?next=/habits` isn't taken for /habits. */
export const expectPath = (page: Page, path: string) => expect(page).toHaveURL((url) => url.pathname === path)
/**
 * Go to a page the way a person would (SPEC §2 Navigation): a tab or side-menu link, or under More; the Dashboard
 * is "My Brain".
 */
export async function goTo(page: Page, name: string | RegExp) {
  if (name === 'Dashboard') {
    await page.getByRole('link', { name: 'My Brain' }).locator('visible=true').first().click()
    return
  }
  // SPEC §2 Header: Account is in the header, not under More.
  if (name === 'Account') return page.getByTestId('header-account').click()
  const nav = mainNav(page)
  await expect(nav).toBeVisible()
  const link = nav.getByRole('link', { name })
  if (await link.isVisible()) return link.click()
  await openMore(page)
  const sheet = page.getByRole('dialog', { name: 'More' })
  if (await sheet.isVisible()) return sheet.getByRole('link', { name }).click()
  await nav.getByRole('link', { name }).click()
}

/** Open More: the panel on a phone, or the rest of the side menu on a wider screen (if it's closed). */
export async function openMore(page: Page) {
  const more = mainNav(page).getByRole('button', { name: /^More/ })
  if ((await more.getAttribute('aria-expanded')) === 'true') return
  await more.click()
}
