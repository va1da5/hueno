import { useMemo, type ReactNode } from 'react'
import { Blend, Brush, PaintBucket, Eraser, Pencil, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { PaintColor, PipelineResult } from '@/pipeline/index.ts'
import type { Mode } from '@/components/LayerEditor.tsx'
import type { Paint } from '@/pipeline/palettes.ts'
import { layerKey } from '@/layers.ts'
import { BLINK_SPEEDS, blinkAttrs, type BlinkSpeed } from '@/blink.ts'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { brushHints } from '@/brushes.ts'
import { batch, CM2_PER_ML, formatMl, mlFor, tubeUsage } from '@/amounts.ts'

/** Paint name, or the paints of a mix. */
export const paintName = (c: PaintColor, palette: Paint[]) =>
  c.recipe ? c.recipe.map(([p]) => palette[p]?.name || palette[p]?.hex || '?').join(' + ') : c.name || c.hex

/** Dark or white text, whichever reads on the paint. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#242424' : '#ffffff'
}

/** A paint pot seen from above: the paint color with its number on the lid, like in a kit. */
export function PaintPot({ hex, label, selected = false, className }: { hex: string; label: string; selected?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full border border-black/20 text-sm font-bold tabular-nums',
        'shadow-[inset_0_0_0_3px_rgb(255_255_255/0.25),inset_0_-3px_0_rgb(0_0_0/0.14)]',
        selected && 'ring-2 ring-primary ring-offset-2',
        className,
      )}
      style={{ background: hex, color: inkOn(hex) }}
    >
      {label}
    </span>
  )
}

const LAYER_TITLE = { lines: 'Fine lines', highlights: 'Highlights' }
const LAYER_HINT = {
  lines: 'After the patches: paint over them with a liner or round #0',
  highlights: 'Very last: small dabs with the tip of a round #0',
}

interface Props {
  result: PipelineResult
  palette: Paint[] // paints the recipes refer to
  selected: Set<number>
  onSelect: (s: Set<number>) => void
  blink: boolean
  onBlink: (b: boolean) => void
  blinkSpeed: BlinkSpeed
  onBlinkSpeed: (s: BlinkSpeed) => void
  blinkSoft: boolean
  onBlinkSoft: (b: boolean) => void
  editing: Mode | null
  onEdit?: (m: Mode) => void // no edit buttons without it
  title?: string
  hint?: string
  extra?: ReactNode // under the hint
  blendPairs?: [number, number][] // paints meeting at a soft edge to blend
  outlines: boolean
  onOutlines: (b: boolean) => void
  dark: boolean
  onDark: (b: boolean) => void
  order: number[] // selection keys in painting order
  done: Set<number>
  onDone: (d: Set<number>) => void
  planOrder: boolean // list paints in painting order instead of by number
  onPlanOrder: (b: boolean) => void
  onNext: () => void
  cm2PerPx: number // canvas area of one guide pixel
}

/** "Flat 12 mm, round #2 for the narrowest (2 mm)". */
const brushText = (h: NonNullable<ReturnType<typeof brushHints>[number]>) =>
  `${h.flatMm ? `Flat ${h.flatMm} mm, ${h.small} for the narrowest` : h.small[0].toUpperCase() + h.small.slice(1) + ', narrowest'} (${h.narrowMm < 1 ? '< 1' : Math.round(h.narrowMm)} mm)`

/** "make 6 ml now: 4 + 2 ml" for a mix, in recipe order. */
const batchText = (c: PaintColor, ml: number) => {
  const b = batch(c, ml)
  return `make ${b.total} ml now: ${b.parts.join(' + ')} ml`
}

export function PaintList({ result, palette, selected, onSelect, blink, onBlink, blinkSpeed, onBlinkSpeed, blinkSoft, onBlinkSoft, editing, onEdit, order, done, onDone, planOrder, onPlanOrder, onNext, cm2PerPx, title = 'Paints', hint = 'Select a paint to fill its patches on the guide.', extra, blendPairs = [], outlines, onOutlines, dark, onDark }: Props) {
  const total = result.width * result.height
  const finished = order.filter((k) => done.has(k)).length
  // a mix used by patches and a layer is mixed once, for both
  const mixPx = new Map<string, number>()
  for (const c of [...result.colors, ...result.layers.flatMap((l) => l.colors)]) if (c.recipe) mixPx.set(c.hex, (mixPx.get(c.hex) ?? 0) + c.area)
  const tubes = tubeUsage(result, palette, cm2PerPx)
  // a full pixel scan: only when the patches or the canvas size change, not on every layer stroke
  const mmPerPx = Math.sqrt(cm2PerPx) * 10
  // eslint-disable-next-line react-hooks/exhaustive-deps -- labels change with every patch set or patch edit
  const brushes = useMemo(() => brushHints(result, mmPerPx), [result.labels, result.regionColor, mmPerPx])
  /** Amount and canvas share, right-aligned in a row. */
  const amount = (px: number) => (
    <span className="flex flex-col items-end text-xs tabular-nums text-muted-foreground">
      <span className="font-semibold text-foreground">{formatMl(mlFor(px, cm2PerPx))}</span>
      {((px / total) * 100).toFixed(1)}%
    </span>
  )
  const preview = blinkAttrs(true, blinkSpeed, blinkSoft)
  const blendsWith = (i: number) => blendPairs.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])).map((j) => result.colors[j].label)
  const paintKeys = planOrder ? order.filter((k) => k >= 0) : [...result.colors.keys()]
  const tick = (k: number, on: boolean) => {
    const n = new Set(done)
    if (on) n.add(k)
    else n.delete(k)
    onDone(n)
  }
  /** Done checkbox in front of a row; a sibling, since rows are buttons. */
  const doneBox = (k: number, name: string) => (
    <Checkbox className="mt-5 ml-1" checked={done.has(k)} onCheckedChange={(v) => tick(k, v === true)} aria-label={`${name} done`} />
  )
  const toggle = (i: number) => {
    const n = new Set(selected)
    if (!n.delete(i)) n.add(i)
    onSelect(n)
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b px-4 py-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">{title}</h2>
          <span className="text-sm text-muted-foreground tabular-nums">{finished} of {order.length} done</span>
        </div>
        <p className="text-sm text-muted-foreground">{hint}</p>
        {extra}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onSelect(new Set([...result.colors.keys(), ...result.layers.map((_, i) => layerKey(i))]))}><PaintBucket />Fill all</Button>
          <Button size="sm" variant="outline" onClick={() => onSelect(new Set())}><Eraser />Clear</Button>
          {onEdit && <Button size="sm" variant={editing === 'patches' ? 'secondary' : 'outline'} className="ml-auto" aria-pressed={editing === 'patches'} title="Repaint or split patches the automatic step got wrong" onClick={() => onEdit('patches')}><Pencil />Edit</Button>}
        </div>
        <div className="flex items-center gap-2">
          <Switch id="blink" checked={blink} onCheckedChange={onBlink} />
          <Label htmlFor="blink">Blink selected patches</Label>
        </div>
        {blink && (
          // indented under the switch it belongs to; a live dot shows the rhythm before looking at the canvas
          <div className="ml-11 space-y-2">
            <div className="flex items-center gap-2">
              <ToggleGroup type="single" variant="outline" size="sm" spacing={0} aria-label="Blink speed" value={blinkSpeed} onValueChange={(v) => v && onBlinkSpeed(v as BlinkSpeed)}>
                {BLINK_SPEEDS.map((s) => <ToggleGroupItem key={s} value={s} className="capitalize">{s}</ToggleGroupItem>)}
              </ToggleGroup>
              <span style={preview.style} className={`size-3 shrink-0 rounded-full bg-primary ${preview.className}`} title="Preview" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="blink-soft" checked={blinkSoft} onCheckedChange={(v) => onBlinkSoft(v === true)} />
              <Label htmlFor="blink-soft" className="font-normal">Soft fade instead of flashing</Label>
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Switch id="outlines" checked={outlines} onCheckedChange={onOutlines} />
          <Label htmlFor="outlines" title="Off: only the selected patches show, also in the projector. Helps with small patches, fine lines and highlights.">Show outlines and numbers</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="dark" checked={dark} onCheckedChange={onDark} />
          <Label htmlFor="dark" title="The projector lights only the patches and lines, not the whole canvas">Black background</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="plan" checked={planOrder} onCheckedChange={onPlanOrder} />
          <Label htmlFor="plan">List in painting order</Label>
        </div>
        <Button size="sm" className="w-full" disabled={finished === order.length} onClick={onNext} title="Tick off the selected paint and show the next one (N, or → in the projector)">
          <SkipForward />{selected.size ? 'Done, next paint' : finished ? 'Continue with the next paint' : 'Start with the first paint'}
        </Button>
      </div>
      <ul className="relative min-h-0 flex-1 overflow-y-auto p-2" aria-label="Paints">
        {paintKeys.map((i) => {
          const c = result.colors[i]
          if (!c.area) return null // a paint patch edits no longer use
          const on = selected.has(i)
          return (
            <li key={i} className={cn('flex items-start gap-1', done.has(i) && 'opacity-55')}>
              {doneBox(i, paintName(c, palette))}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(i)}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  on && 'bg-accent',
                )}
              >
                <PaintPot hex={c.hex} label={c.label} selected={on} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {paintName(c, palette)}
                  </span>
                  {c.recipe && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="flex" aria-hidden="true">
                        {c.recipe.map(([p]) => <span key={p} className="-ml-0.5 size-2.5 rounded-full border border-white first:ml-0" style={{ background: palette[p].hex }} />)}
                      </span>
                      Mix {c.recipe.map(([, n]) => n).join(' : ')}, {batchText(c, mlFor(mixPx.get(c.hex)!, cm2PerPx))}
                    </span>
                  )}
                  {blendsWith(i).length > 0 && (
                    <span className="mt-0.5 flex items-start gap-1.5 text-xs text-primary">
                      <Blend className="mt-px size-3 shrink-0" aria-hidden="true" />Blend while wet with {blendsWith(i).join(', ')}
                    </span>
                  )}
                  {brushes[i] && (
                    <span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Brush className="mt-px size-3 shrink-0" aria-hidden="true" />{brushText(brushes[i])}
                    </span>
                  )}
                </span>
                {amount(c.area)}
              </button>
            </li>
          )
        })}
        {result.layers.map((l, i) => {
          const key = layerKey(i), on = selected.has(key)
          const used = l.colors.filter((c) => c.area > 0)
          // mixes only this layer uses have no row of their own: show their recipe here
          const extra = used.filter((c) => c.recipe && !result.colors.some((g) => g.hex === c.hex))
          return (
            <li key={l.kind} className={cn('flex items-start gap-1', i === 0 && 'mt-1 border-t pt-1', done.has(key) && 'opacity-55')}>
              {used.length ? doneBox(key, LAYER_TITLE[l.kind]) : <span className="w-5 shrink-0" />}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(key)}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  on && 'bg-accent',
                )}
              >
                <span className="flex shrink-0">
                  {used.length
                    ? used.map((c, j) => <PaintPot key={j} hex={c.hex} label={c.label} selected={on} className={cn(j > 0 && '-ml-6')} />)
                    : <span className="size-10 rounded-full border border-dashed border-muted-foreground/50" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{LAYER_TITLE[l.kind]}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {used.length ? `${LAYER_HINT[l.kind]}, paint ${used.map((c) => c.label).join(', ')}` : 'None yet: draw them with Edit'}
                  </span>
                  {extra.map((c) => (
                    <span key={c.hex} className="mt-0.5 block text-xs text-muted-foreground">{c.label} = {paintName(c, palette)}, mix {c.recipe!.map(([, n]) => n).join(' : ')}, {batchText(c, mlFor(mixPx.get(c.hex)!, cm2PerPx))}</span>
                  ))}
                </span>
                {used.length > 0 && amount(used.reduce((s, c) => s + c.area, 0))}
              </button>
              {onEdit && <Button variant={editing === l.kind ? 'secondary' : 'ghost'} size="icon-sm" className="mt-3" aria-label={`Edit ${LAYER_TITLE[l.kind].toLowerCase()}`} aria-pressed={editing === l.kind} onClick={() => onEdit(l.kind)}><Pencil /></Button>}
            </li>
          )
        })}
        {blendPairs.length > 0 && (
          <li className="mt-2 space-y-1.5 border-t px-2 pt-3 pb-1">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Blend className="size-3.5 text-primary" aria-hidden="true" />Blend edges</h3>
            <p className="text-xs text-muted-foreground">
              Dotted blue borders are soft in the photo. Paint both sides in one session, the second while the first is still wet (a drop of slow-dry medium helps), then stroke along the border with a clean, damp brush until the step disappears.
            </p>
          </li>
        )}
        {tubes.some((v) => v > 0) && (
          <li className="mt-2 space-y-1.5 border-t px-2 pt-3 pb-2">
            <h3 className="text-sm font-semibold">From your tubes</h3>
            <p className="text-xs text-muted-foreground">
              Rough amounts for 2 coats ({CM2_PER_ML} cm² per ml), mixes as made. Mix each one in one go and keep it in a sealed pot: a second batch never matches exactly.
            </p>
            <ul className="space-y-1">
              {palette.map((p, i) => ({ p, i, ml: tubes[i] })).filter((t) => t.ml > 0).sort((a, b) => b.ml - a.ml).map(({ p, i, ml }) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className="size-3.5 shrink-0 rounded-full border border-black/20" style={{ background: p.hex }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{p.name || p.hex}</span>
                  <span className="tabular-nums text-muted-foreground">{formatMl(ml)}</span>
                </li>
              ))}
            </ul>
          </li>
        )}
      </ul>
    </div>
  )
}
