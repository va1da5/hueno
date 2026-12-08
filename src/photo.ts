// The photo as the pipeline sees it: cropped to the canvas, downscaled, with the photo edit applied.
import { applyEdit, cropMap, isNeutral, rasterize, type Masks, type PhotoEdit } from './adjust.ts'
import { cropRect, type Crop } from './crop.ts'

export interface CroppedPhoto {
  image: ImageData
  map: ReturnType<typeof cropMap> // full-photo coordinates <-> this image
}

export interface EditedPhoto extends CroppedPhoto {
  detail: Uint8Array | null // painted detail for the pipeline: 1 more, 2 less; null without such strokes
  masks: Masks | null
}

/** Crop to `aspect` and downscale to `longSide`. */
export function cropPhoto(img: ImageBitmap, aspect: number, crop: Crop, longSide: number): CroppedPhoto {
  const r = cropRect(img.width, img.height, aspect, crop)
  const scale = Math.min(1, longSide / Math.max(r.sw, r.sh))
  const w = Math.round(r.sw * scale), h = Math.round(r.sh * scale)
  const ctx = new OffscreenCanvas(w, h).getContext('2d')!
  ctx.fillStyle = '#fff' // transparent areas are white canvas, not black
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h)
  return { image: ctx.getImageData(0, 0, w, h), map: cropMap(img.width, img.height, r, w, h) }
}

/** The edit applied to a copy of the cropped photo (the same photo back when the edit is neutral). */
export function applyPhotoEdit({ image, map }: CroppedPhoto, edit: PhotoEdit): EditedPhoto {
  if (isNeutral(edit)) return { image, map, detail: null, masks: null }
  const { width: w, height: h } = image
  const out = new ImageData(new Uint8ClampedArray(image.data), w, h)
  const masks = edit.strokes.length ? rasterize(edit.strokes, w, h, map) : null
  applyEdit(out.data, w, h, edit, masks)
  let detail: Uint8Array | null = null
  if (masks && edit.strokes.some((s) => s.kind === 'detail' || s.kind === 'simplify')) {
    detail = new Uint8Array(w * h)
    for (let p = 0; p < detail.length; p++) detail[p] = masks.detail[p] > 0.5 ? 1 : masks.simplify[p] > 0.5 ? 2 : 0
  }
  return { image: out, map, detail, masks }
}
