// "Save my look": the user's own themes, kept in this browser for every photo (like saved palettes).
import { parseEdit, type PhotoEdit } from './adjust.ts'

export interface Look { name: string; edit: PhotoEdit } // brush strokes and the paint fit are not part of a look

const KEY = 'hueno.looks'

/** The parts of an edit that make a look: no strokes (they belong to one photo), no paint fit (one palette). */
export const lookOf = (e: PhotoEdit): PhotoEdit => ({ ...e, strokes: [], fit: null })

/** The look applied to an edit: its photo's strokes and paint fit stay. */
export const applyLook = (e: PhotoEdit, l: Look): PhotoEdit => ({ ...l.edit, strokes: e.strokes, fit: e.fit })

/** Parse stored JSON, dropping anything malformed: storage is outside our control. */
export function parseLooks(json: string | null): Look[] {
  let data: unknown
  try {
    data = JSON.parse(json ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  return data.filter((l) => typeof l?.name === 'string' && l.name.trim() && typeof l.edit?.adj === 'object')
    .map((l) => ({ name: l.name, edit: lookOf(parseEdit({ ...l.edit, strokes: [] })) }))
}

export const loadLooks = (): Look[] => parseLooks(localStorage.getItem(KEY))

/** Throws if storage is full or blocked. */
export const storeLooks = (looks: Look[]): void => localStorage.setItem(KEY, JSON.stringify(looks))
