// SPEC §10 Assistant connector: the app's rules read formatted notes with the browser's DOMParser (plain words, task
// steps), which a server function doesn't have. linkedom's DOMParser stands in, so the same rules run unchanged.
import { DOMParser as LinkedomParser } from 'linkedom'

/**
 * linkedom leaves a bare piece of HTML outside <body>, where a browser puts it inside, so the rules would find no
 * words. Each piece is wrapped in a whole page first, as a browser reads it.
 */
class ServerDomParser {
  private readonly parser = new LinkedomParser()
  parseFromString(markup: string, type: string) {
    const whole = type === 'text/html' && !/<body[\s>]/i.test(markup) ? `<!doctype html><html><head></head><body>${markup}</body></html>` : markup
    return this.parser.parseFromString(whole, type as 'text/html')
  }
}

/** Installs the stand-in where there is no DOMParser (the server); does nothing in a browser. */
export function installDomShim(): void {
  if (typeof globalThis.DOMParser !== 'undefined') return
  ;(globalThis as { DOMParser?: unknown }).DOMParser = ServerDomParser
}
