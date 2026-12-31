// SPEC §5 Account page, Hide what's done: whether my lists leave out completed tasks and checked Vault items. Only how
// my lists look on this device: nothing is deleted, nobody else sees a change, and signing out forgets it.
import { readKey, writeKey } from '@/ui/storage'

/** What can be hidden once it's done: tasks (task lists and the calendar) or Vault items (inside a bucket). */
export const HIDEABLE = ['tasks', 'vault'] as const
export type Hideable = (typeof HIDEABLE)[number]

const keyOf = (what: Hideable) => `my-brain:hide-done:${what}`

/** Whether this device hides them; off until I turn it on. */
export const hidesDone = (what: Hideable): boolean => readKey(keyOf(what)) === '1'

/** Hides them on this device, or shows them again. */
export function setHidesDone(what: Hideable, on: boolean): void {
  writeKey(keyOf(what), on ? '1' : null)
}
