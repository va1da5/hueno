import { PaintBucket, Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { PipelineResult } from '@/pipeline/index.ts'
import type { Paint } from '@/pipeline/palettes.ts'
import { LINES } from '@/render.ts'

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

interface Props {
  result: PipelineResult
  palette: Paint[] // paints the recipes refer to
  selected: Set<number>
  onSelect: (s: Set<number>) => void
  blink: boolean
  onBlink: (b: boolean) => void
}

export function PaintList({ result, palette, selected, onSelect, blink, onBlink }: Props) {
  const total = result.width * result.height
  const toggle = (i: number) => {
    const n = new Set(selected)
    if (!n.delete(i)) n.add(i)
    onSelect(n)
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b px-4 py-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">Paints</h2>
          <span className="text-sm text-muted-foreground">{result.colors.length} colors</span>
        </div>
        <p className="text-sm text-muted-foreground">Select a paint to fill its patches on the guide.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onSelect(new Set([...result.colors.keys(), ...(result.lines ? [LINES] : [])]))}><PaintBucket />Fill all</Button>
          <Button size="sm" variant="outline" onClick={() => onSelect(new Set())}><Eraser />Clear</Button>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="blink" checked={blink} onCheckedChange={onBlink} />
          <Label htmlFor="blink">Blink selected patches</Label>
        </div>
      </div>
      <ul className="relative min-h-0 flex-1 overflow-y-auto p-2" aria-label="Paints">
        {result.colors.map((c, i) => {
          const on = selected.has(i)
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(i)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  on && 'bg-accent',
                )}
              >
                <PaintPot hex={c.hex} label={c.label} selected={on} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {c.recipe ? c.recipe.map(([p]) => palette[p].name || palette[p].hex).join(' + ') : c.name || c.hex}
                  </span>
                  {c.recipe && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="flex" aria-hidden="true">
                        {c.recipe.map(([p]) => <span key={p} className="-ml-0.5 size-2.5 rounded-full border border-white first:ml-0" style={{ background: palette[p].hex }} />)}
                      </span>
                      Mix {c.recipe.map(([, n]) => n).join(' : ')}
                    </span>
                  )}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{((c.area / total) * 100).toFixed(1)}%</span>
              </button>
            </li>
          )
        })}
        {result.lines && result.lineColor !== undefined && (
          <li className="mt-1 border-t pt-1">
            <button
              type="button"
              aria-pressed={selected.has(LINES)}
              onClick={() => toggle(LINES)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                selected.has(LINES) && 'bg-accent',
              )}
            >
              <PaintPot hex={result.colors[result.lineColor].hex} label={result.colors[result.lineColor].label} selected={selected.has(LINES)} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Fine lines</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">Last step: paint over the patches with a fine brush, paint {result.colors[result.lineColor].label}</span>
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{((result.lineArea! / total) * 100).toFixed(1)}%</span>
            </button>
          </li>
        )}
      </ul>
    </div>
  )
}
