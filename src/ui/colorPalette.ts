// SPEC §5 Account page, Color palette: choices are local, including the last color Rainbow used.
import { readonly, ref } from 'vue'
import { huePalette, huePalettes, type HuePalette, type Palette, type PaletteChoice } from '@/ui/palettes'
import { readKey, writeKey, writeSessionKey } from '@/ui/storage'

const CHOICE = 'my-brain:color-palette'
const LAST_RAINBOW = 'my-brain:rainbow-last'
const SESSION_COLOR = 'my-brain:rainbow-session'
const FIRST = huePalettes[0].id

const choice = ref<PaletteChoice>('default')
const active = ref<Palette>('default')
export const colorPaletteChoice = readonly(choice)
export const activeColorPalette = readonly(active)

function applyPalette(palette: Palette): void {
  active.value = palette
  const root = document.documentElement
  const hue = huePalette(palette)
  if (hue) {
    root.dataset.paletteNeutral = hue.neutral
    root.dataset.paletteAccent = hue.id
  } else {
    delete root.dataset.paletteNeutral
    delete root.dataset.paletteAccent
  }
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (themeColor) {
    const background = getComputedStyle(root).getPropertyValue('--bg').trim()
    if (background) themeColor.content = background
  }
}

function lastColor(): HuePalette | undefined {
  return huePalette(readKey(LAST_RAINBOW))?.id
}

function rememberRainbow(color: HuePalette): boolean {
  if (!writeSessionKey(SESSION_COLOR, color)) return false
  writeKey(LAST_RAINBOW, color)
  return true
}

function startRainbowSession(): HuePalette {
  const existing = huePalette(readKey(SESSION_COLOR, 'session'))?.id
  if (existing) return existing
  const last = lastColor()
  const offset = huePalettes.findIndex(({ id }) => id === last)
  const next = huePalettes[(offset + 1) % huePalettes.length]!.id
  // A blocked session store cannot tell a reload from a fresh start. Keep the last color in that case.
  return rememberRainbow(next) ? next : last ?? FIRST
}

/** Apply the saved selection before the app mounts, advancing Rainbow once for a fresh browser session. */
export function initializeColorPalette(): void {
  const saved = readKey(CHOICE)
  choice.value = saved === 'rainbow' ? 'rainbow' : huePalette(saved)?.id ?? 'default'
  if (choice.value === 'rainbow') {
    applyPalette(startRainbowSession())
  } else {
    writeSessionKey(SESSION_COLOR, null)
    applyPalette(choice.value)
  }
}

/** Switch immediately and report whether this device remembered the choice. */
export function chooseColorPalette(palette: PaletteChoice): boolean {
  const stored = palette === 'default' ? null : palette
  writeKey(CHOICE, stored)
  const saved = readKey(CHOICE) === stored
  if (palette === choice.value) return saved
  choice.value = palette
  if (palette === 'rainbow') {
    const start = lastColor() ?? huePalette(active.value)?.id ?? FIRST
    rememberRainbow(start)
    applyPalette(start)
  } else {
    writeSessionKey(SESSION_COLOR, null)
    applyPalette(palette)
  }
  return saved
}

/** Restore the default after the device's account settings have been cleared. */
export function resetColorPalette(): void {
  choice.value = 'default'
  writeSessionKey(SESSION_COLOR, null)
  applyPalette('default')
}
