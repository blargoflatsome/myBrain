import type { Locator, Page } from '@playwright/test'
import { messages as msg } from '../../../messages'

// SPEC §5 Calendar: the event editor folds its sections away. These open one if it isn't open already
// (a fold-out can start open, so clicking blindly could close it).
async function openFold(fold: Locator) {
  await fold.waitFor()
  if (!(await fold.evaluate((d) => (d as HTMLDetailsElement).open))) await fold.locator('summary').click()
}
/** Open the event editor's Attendees section. */
export const openAttendees = (dialog: Locator) => openFold(dialog.getByTestId('event-people'))
/** Open the event editor's Schedule section. */
export const openSchedule = (dialog: Locator) => openFold(dialog.getByTestId('event-schedule'))
/** From an event open on the calendar: edit it and open Contacts. Gives back the editor and the Contacts window. */
export async function openContacts(page: Page) {
  await page.getByTestId('calendar-item').getByRole('button', { name: msg.calendar.view.edit }).click()
  const dialog = page.getByRole('dialog', { name: msg.calendar.editor.heading })
  await openAttendees(dialog)
  await dialog.getByRole('button', { name: msg.invites.contacts }).click()
  return { dialog, contacts: page.getByRole('dialog', { name: msg.contacts.heading }) }
}
