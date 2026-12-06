import { isHex } from './pipeline/color.ts'
import { MAX_COLORS, type Paint } from './pipeline/palettes.ts'

export interface SavedPalette {
  name: string
  paints: Paint[]
}

const KEY = 'hueno.palettes'

/** Parse stored JSON, dropping anything malformed: storage is outside our control. */
export function parseSaved(json: string | null): SavedPalette[] {
  let data: unknown
  try {
    data = JSON.parse(json ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  return data.filter((p): p is SavedPalette =>
    typeof p?.name === 'string' && p.name.trim() !== '' &&
    Array.isArray(p.paints) && p.paints.length >= 2 && p.paints.length <= MAX_COLORS &&
    p.paints.every((c: Paint) => typeof c?.name === 'string' && typeof c.hex === 'string' && isHex(c.hex)))
}

export const loadPalettes = (): SavedPalette[] => parseSaved(localStorage.getItem(KEY))

/** Throws if storage is full or blocked. */
export const storePalettes = (palettes: SavedPalette[]): void => localStorage.setItem(KEY, JSON.stringify(palettes))
