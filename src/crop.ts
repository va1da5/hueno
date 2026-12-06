/** Crop in canvas proportions: center as photo fractions, zoom 1 = the largest crop that fits. */
export interface Crop { x: number; y: number; zoom: number }
export const CENTER_CROP: Crop = { x: 0.5, y: 0.5, zoom: 1 }

/** Source rectangle in photo pixels, kept inside the photo. */
export function cropRect(imgW: number, imgH: number, aspect: number, { x, y, zoom }: Crop) {
  let sw = imgW, sh = imgH
  if (sw / sh > aspect) sw = sh * aspect
  else sh = sw / aspect
  sw /= zoom
  sh /= zoom
  const sx = Math.min(imgW - sw, Math.max(0, x * imgW - sw / 2))
  const sy = Math.min(imgH - sh, Math.max(0, y * imgH - sh / 2))
  return { sx, sy, sw, sh }
}
