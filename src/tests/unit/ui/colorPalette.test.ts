// @vitest-environment jsdom
/// <reference types="node" />
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import ColorPaletteSetting from '@/account/components/ColorPaletteSetting.vue'
import { messages } from '@/messages'
import {
  activeColorPalette, chooseColorPalette, colorPaletteChoice, initializeColorPalette, resetColorPalette,
} from '@/ui/colorPalette'
import { huePalettes } from '@/ui/palettes'
import { clearAppKeys } from '@/ui/storage'

const root = document.documentElement
const mainCss = readFileSync('src/style.css', 'utf8')
const paletteCss = readFileSync('src/palettes.css', 'utf8')

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  initializeColorPalette()
})

describe('SPEC §5 Account page: Color palette', () => {
  it('marks the selected card and returns focus to the closed picker', async () => {
    const picker = mount(ColorPaletteSetting, { attachTo: document.body })
    try {
      const list = picker.get('details')
      const trigger = picker.get('summary')
      list.element.open = true
      const teal = picker.findAll('button').find((button) => button.attributes('aria-label') === messages.colorPalette.options.teal)
      if (!teal) throw new Error('Missing Sage + Teal choice')
      expect(teal.get('[data-palette-accent="teal"]').attributes('aria-hidden')).toBe('true')
      await teal.trigger('click')
      await flushPromises()

      expect(list.element.open).toBe(false)
      expect(document.activeElement).toBe(trigger.element)
      expect(trigger.text()).toContain(messages.colorPalette.options.teal)
      expect(teal.attributes('aria-pressed')).toBe('true')
      expect(picker.get('[role="status"]').text()).toBe(messages.profile.saved)
    } finally {
      picker.unmount()
    }
  })

  it('uses the chosen palette immediately and keeps it when the app is opened again', () => {
    chooseColorPalette('teal')
    expect(root.dataset.paletteAccent).toBe('teal')

    sessionStorage.clear()
    initializeColorPalette()
    expect(colorPaletteChoice.value).toBe('teal')
    expect(root.dataset.paletteAccent).toBe('teal')
  })

  it('advances after each fresh session, keeps the color on reload and loops after all 25 hues', () => {
    chooseColorPalette('rainbow')
    const seen = new Set<string>()

    for (const { id } of huePalettes) {
      expect(activeColorPalette.value).toBe(id)
      expect(root.dataset.paletteAccent).toBe(id)
      seen.add(id)
      initializeColorPalette()
      expect(activeColorPalette.value).toBe(id)
      sessionStorage.clear()
      initializeColorPalette()
    }

    expect(seen.size).toBe(25)
    expect(activeColorPalette.value).toBe(huePalettes[0].id)
    expect(colorPaletteChoice.value).toBe('rainbow')
  })

  it('returns to the default and forgets the cycle when the device settings are cleared', () => {
    chooseColorPalette('teal')
    chooseColorPalette('rainbow')
    clearAppKeys()
    resetColorPalette()

    expect(root.dataset.paletteAccent).toBeUndefined()
    expect(colorPaletteChoice.value).toBe('default')
    initializeColorPalette()
    chooseColorPalette('rainbow')
    expect(activeColorPalette.value).toBe(huePalettes[0].id)
  })
})

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[\da-f]{6}$/i)
  const parts = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
  const [red, green, blue] = parts.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(first: string, second: string): number {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('SPEC §2: palette text, controls and focus retain WCAG AA contrast', () => {
  it.each(huePalettes)('$id', ({ id }) => {
    const styles = document.createElement('style')
    styles.textContent = mainCss.match(/:root \{[\s\S]+?(?=  color-scheme: dark;)/)?.[0] + `}\n${paletteCss}`
    document.head.append(styles)

    try {
      chooseColorPalette(id)
      const computed = getComputedStyle(root)
      const color = (token: string) => computed.getPropertyValue(token).trim()
      const accent = color('--palette-accent')
      const backgrounds = ['--bg', '--surface', '--task-card'].map(color)
      const ink = ['--ink', '--muted', '--carried', '--danger', '--warning', '--done', '--star'].map(color)
      const accentText = color('--accent-text') || accent
      for (const background of backgrounds) {
        for (const text of [...ink, accentText]) {
          expect(contrast(text, background), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5)
        }
        expect(contrast(color('--control'), background)).toBeGreaterThanOrEqual(3)
        expect(contrast(accent, background)).toBeGreaterThanOrEqual(3)
      }
      expect(contrast(color('--accent-ink'), accent)).toBeGreaterThanOrEqual(4.5)
    } finally {
      styles.remove()
    }
  })
})
