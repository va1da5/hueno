import type { PipelineResult } from './pipeline/index.ts'

/** Label font size for a patch whose inner radius is `rad` px. */
export const labelSize = (rad: number) => Math.min(36, Math.max(7, rad * 1.1))

// Printed lines and numbers must vanish under paint: light grey; numbers small and thin, no halo.
const LINE_INK = '#aaa'
const LABEL_MM = [1.5, 2.5] // font size range on the canvas, mm
const LABEL_INK = '#999'

/** Pixel-edge outlines and labels as SVG, sized in cm for printing. Coordinates stay in image pixels. */
export function guideSvg(r: PipelineResult, widthCm: number, heightCm: number, lineWidth: number, font = 'system-ui'): string {
  const { width: w, height: h, region } = r
  const d: string[] = []
  // horizontal edges between rows y and y+1, merged into runs
  for (let y = 0; y < h - 1; y++) {
    let start = -1
    for (let x = 0; x <= w; x++) {
      const edge = x < w && region[y * w + x] !== region[(y + 1) * w + x]
      if (edge && start < 0) start = x
      else if (!edge && start >= 0) { d.push(`M${start} ${y + 1}h${x - start}`); start = -1 }
    }
  }
  // vertical edges between columns x and x+1
  for (let x = 0; x < w - 1; x++) {
    let start = -1
    for (let y = 0; y <= h; y++) {
      const edge = y < h && region[y * w + x] !== region[y * w + x + 1]
      if (edge && start < 0) start = y
      else if (!edge && start >= 0) { d.push(`M${x + 1} ${start}v${y - start}`); start = -1 }
    }
  }

  // fine lines as filled pixel runs, to trace or paint last
  const lines: string[] = []
  for (let y = 0; r.lines && y < h; y++) {
    let start = -1
    for (let x = 0; x <= w; x++) {
      const on = x < w && r.lines[y * w + x] === 1
      if (on && start < 0) start = x
      else if (!on && start >= 0) { lines.push(`M${start} ${y}h${x - start}v1h${start - x}z`); start = -1 }
    }
  }

  const pxPerMm = w / (widthCm * 10)
  const texts: string[] = []
  for (let reg = 0; reg < r.regionColor.length; reg++) {
    const [x, y, rad] = r.labels.subarray(reg * 3, reg * 3 + 3)
    const size = Math.min(LABEL_MM[1] * pxPerMm, Math.max(LABEL_MM[0] * pxPerMm, rad * 1.1))
    texts.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size.toFixed(2)}">${r.colors[r.regionColor[reg]].label}</text>`)
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthCm}cm" height="${heightCm}cm" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="white" stroke="${LINE_INK}" stroke-width="${lineWidth * 2}"/>
<path d="${d.join('')}" fill="none" stroke="${LINE_INK}" stroke-width="${lineWidth}" stroke-linecap="square"/>
${lines.length ? `<path d="${lines.join('')}" fill="${LINE_INK}"/>\n` : ''}<g font-family='${font}, system-ui, sans-serif' font-weight="300" text-anchor="middle" dominant-baseline="central" fill="${LABEL_INK}">
${texts.join('\n')}
</g>
</svg>
`
}
