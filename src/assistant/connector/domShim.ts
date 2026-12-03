// SPEC §10 Assistant connector: the app's rules read formatted notes with the browser's DOMParser (plain words, task
// steps), which a server function doesn't have. linkedom's DOMParser stands in, so the same rules run unchanged.
import { DOMParser as ServerDomParser } from 'linkedom'

/** Installs the stand-in where there is no DOMParser (the server); does nothing in a browser. */
export function installDomShim(): void {
  if (typeof globalThis.DOMParser !== 'undefined') return
  ;(globalThis as { DOMParser?: unknown }).DOMParser = ServerDomParser
}
