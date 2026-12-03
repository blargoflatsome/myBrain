// @vitest-environment node
// The connector runs in a Netlify Function: no browser, so DOMPurify can't work there. This file runs without jsdom.
import { describe, expect, it } from 'vitest'
import { installDomShim } from '@/assistant/connector/domShim'

describe('SPEC §10 Assistant connector: formatted text on the server', () => {
  it('loads without a browser, and a Post It keeps only the words, with no markup surviving', async () => {
    installDomShim()
    const { cleanHtml } = await import('@/journal/body')
    const written = '<p onclick="steal()">Buy <b>milk</b></p><script>steal()</script><img src=x onerror=steal()><a href="javascript:steal()">tap</a>'
    expect(cleanHtml(written)).toBe('<p>Buy milk</p><p>steal()tap</p>')
    expect(cleanHtml('<p> </p>')).toBe('')
  })
})
