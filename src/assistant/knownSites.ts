// SPEC §10 Assistant connector, The consent page: the sites known assistants send me back to after I allow them. Any
// other site gets a calm warning, so a lookalike app's name alone can't fool me. Add a site when its app is registered.
export const KNOWN_ASSISTANT_SITES = ['claude.ai', 'claude.com']

/** The site (host) an address sends me to, or '' when it isn't a web address. */
export function siteOf(address: string): string {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.hostname : ''
  } catch {
    return ''
  }
}

/** True for a known assistant's site or one of its subdomains. */
export const isKnownSite = (site: string) => KNOWN_ASSISTANT_SITES.some((known) => site === known || site.endsWith(`.${known}`))
