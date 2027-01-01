// SPEC §5 Account page, Color palette: the approved dark palettes, in Rainbow order.
// The color tokens are in palettes.css and the visible names are in messages.ts.

export const huePalettes = [
  { id: 'red', neutral: 'mauve' },
  { id: 'tomato', neutral: 'mauve' },
  { id: 'orange', neutral: 'sand' },
  { id: 'bronze', neutral: 'sand' },
  { id: 'brown', neutral: 'sand' },
  { id: 'gold', neutral: 'sand' },
  { id: 'amber', neutral: 'sand' },
  { id: 'yellow', neutral: 'sand' },
  { id: 'lime', neutral: 'olive' },
  { id: 'grass', neutral: 'olive' },
  { id: 'green', neutral: 'sage' },
  { id: 'jade', neutral: 'sage' },
  { id: 'mint', neutral: 'sage' },
  { id: 'teal', neutral: 'sage' },
  { id: 'cyan', neutral: 'slate' },
  { id: 'sky', neutral: 'slate' },
  { id: 'blue', neutral: 'slate' },
  { id: 'indigo', neutral: 'slate' },
  { id: 'iris', neutral: 'slate' },
  { id: 'violet', neutral: 'mauve' },
  { id: 'purple', neutral: 'mauve' },
  { id: 'plum', neutral: 'mauve' },
  { id: 'pink', neutral: 'mauve' },
  { id: 'crimson', neutral: 'mauve' },
  { id: 'ruby', neutral: 'mauve' },
] as const

export type HuePalette = (typeof huePalettes)[number]['id']
export type Palette = 'default' | HuePalette
export type PaletteChoice = Palette | 'rainbow'

/** Look up a saved palette ID, which may no longer be in the list. */
export function huePalette(id: string | null) {
  return huePalettes.find((palette) => palette.id === id)
}
