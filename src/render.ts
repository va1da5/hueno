import type { PipelineResult } from './pipeline/index.ts'
import { labelSize } from './svg.ts'
import { layerKey } from './layers.ts'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Fill patches whose color passes `show`, and the shown layers on top in order; everything else stays transparent. */
export function drawFills(ctx: CanvasRenderingContext2D, r: PipelineResult, show: (color: number) => boolean): void {
  const img = ctx.createImageData(r.width, r.height)
  const pal = r.colors.map((c) => rgb(c.hex))
  const layers = r.layers.filter((_, i) => show(layerKey(i))).map((l) => ({ pixels: l.pixels, pal: l.colors.map((c) => rgb(c.hex)) }))
  for (let p = 0; p < r.region.length; p++) {
    const c = r.regionColor[r.region[p]]
    let px = show(c) ? pal[c] : null
    for (const l of layers) if (l.pixels[p]) px = l.pal[l.pixels[p] - 1]
    if (px) img.data.set([...px, 255], p * 4)
  }
  ctx.putImageData(img, 0, 0)
}

/**
 * Patch outlines `lineWidth` pixels thick, plus the paint number in each patch. Borders in `blend` are dotted ultramarine: soften while wet.
 * `dark`: for a black background (a projector sends no light there), light lines and numbers.
 */
export function drawOutlines(ctx: CanvasRenderingContext2D, r: PipelineResult, lineWidth: number, font = 'system-ui', blend?: Uint8Array | null, dark = false): void {
  const { width: w, height: h, region } = r
  const img = ctx.createImageData(w, h)
  const off = Math.floor((lineWidth - 1) / 2)
  for (let p = 0; p < region.length; p++) {
    const x = p % w, y = (p / w) | 0
    const edge = (x < w - 1 && region[p + 1] !== region[p]) || (y < h - 1 && region[p + w] !== region[p])
    if (!edge) continue
    const soft = blend?.[p]
    if (soft && ((x + y) >> 1) % 3 === 0) continue // gaps make it dotted, so it reads as "no hard line here"
    const ink = soft ? (dark ? [140, 160, 255, 255] : [43, 63, 160, 255]) : dark ? [190, 190, 190, 255] : [70, 70, 70, 255]
    for (let dy = 0; dy < lineWidth; dy++) {
      const yy = y - off + dy
      if (yy < 0 || yy >= h) continue
      for (let dx = 0; dx < lineWidth; dx++) {
        const xx = x - off + dx
        if (xx >= 0 && xx < w) img.data.set(ink, (yy * w + xx) * 4)
      }
    }
  }
  ctx.putImageData(img, 0, 0)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = dark ? 'black' : 'white'
  ctx.fillStyle = dark ? '#eee' : '#222'
  for (let reg = 0; reg < r.regionColor.length; reg++) {
    const [x, y, rad] = r.labels.subarray(reg * 3, reg * 3 + 3)
    if (rad <= 0) continue // merged away by a patch edit
    const size = labelSize(rad)
    const text = r.colors[r.regionColor[reg]].label
    ctx.font = `700 ${size}px ${font}, system-ui, sans-serif`
    ctx.lineWidth = Math.max(2, size / 5)
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
  }
}
