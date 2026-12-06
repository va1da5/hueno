import type { PipelineResult } from './pipeline/index.ts'
import { labelSize } from './svg.ts'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Pseudo color index for the fine-line layer, in selections and `show`. */
export const LINES = -1

/** Fill patches whose color passes `show`, and the fine lines on top if show(LINES); everything else stays transparent. */
export function drawFills(ctx: CanvasRenderingContext2D, r: PipelineResult, show: (color: number) => boolean): void {
  const img = ctx.createImageData(r.width, r.height)
  const pal = r.colors.map((c) => rgb(c.hex))
  const lines = r.lines && show(LINES) ? r.lines : null
  for (let p = 0; p < r.region.length; p++) {
    const c = lines?.[p] ? r.lineColor! : r.regionColor[r.region[p]]
    if (lines?.[p] || show(c)) img.data.set([...pal[c], 255], p * 4)
  }
  ctx.putImageData(img, 0, 0)
}

/** Patch outlines `lineWidth` pixels thick, plus the paint number in each patch. */
export function drawOutlines(ctx: CanvasRenderingContext2D, r: PipelineResult, lineWidth: number, font = 'system-ui'): void {
  const { width: w, height: h, region } = r
  const img = ctx.createImageData(w, h)
  const off = Math.floor((lineWidth - 1) / 2)
  for (let p = 0; p < region.length; p++) {
    const x = p % w, y = (p / w) | 0
    const edge = (x < w - 1 && region[p + 1] !== region[p]) || (y < h - 1 && region[p + w] !== region[p])
    if (!edge) continue
    for (let dy = 0; dy < lineWidth; dy++) {
      const yy = y - off + dy
      if (yy < 0 || yy >= h) continue
      for (let dx = 0; dx < lineWidth; dx++) {
        const xx = x - off + dx
        if (xx >= 0 && xx < w) img.data.set([70, 70, 70, 255], (yy * w + xx) * 4)
      }
    }
  }
  ctx.putImageData(img, 0, 0)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'white'
  ctx.fillStyle = '#222'
  for (let reg = 0; reg < r.regionColor.length; reg++) {
    const [x, y, rad] = r.labels.subarray(reg * 3, reg * 3 + 3)
    const size = labelSize(rad)
    const text = r.colors[r.regionColor[reg]].label
    ctx.font = `700 ${size}px ${font}, system-ui, sans-serif`
    ctx.lineWidth = Math.max(2, size / 5)
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
  }
}
