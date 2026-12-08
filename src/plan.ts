import type { PipelineResult } from './pipeline/index.ts'
import { layerKey } from './layers.ts'

/**
 * Selection keys in painting order: paints with the biggest patches first (background and large areas,
 * then detail), then fine lines, then highlights. Acrylic is opaque, so later steps paint over earlier edges.
 */
export function paintingOrder(r: PipelineResult): number[] {
  const patches = new Array<number>(r.colors.length).fill(0)
  for (let reg = 0; reg < r.regionColor.length; reg++) if (r.labels[reg * 3 + 2] > 0) patches[r.regionColor[reg]]++ // live patches only
  const mean = (i: number) => r.colors[i].area / Math.max(1, patches[i])
  const paints = [...r.colors.keys()].filter((i) => r.colors[i].area > 0).sort((a, b) => mean(b) - mean(a))
  return [...paints, ...r.layers.flatMap((l, i) => (l.colors.some((c) => c.area > 0) ? [layerKey(i)] : []))]
}

/** Tick off the selected keys and select the first unfinished one in `order` (none when all are done). */
export function doneNext(order: number[], done: Set<number>, selected: Set<number>): { done: Set<number>; next: number | undefined } {
  const d = new Set([...done, ...selected])
  return { done: d, next: order.find((k) => !d.has(k)) }
}
