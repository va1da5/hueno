import { useRef } from 'react'
import { Brush, Check, Eraser, PaintBucket, Pipette, Redo2, RotateCcw, Scissors, Slash, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { colorValue, recount, segment, strokeAt, type Change, type Kind } from '@/layers.ts'
import type { Layer, PaintColor } from '@/pipeline/index.ts'
import type { Paint } from '@/pipeline/palettes.ts'
import { paintName } from '@/components/PaintList.tsx'

export type Tool = 'brush' | 'erase' | 'line' | 'recolor' | 'remove' | 'pick' | 'repaint' | 'split'
/** What is being edited: a detail layer, or the patches themselves. */
export type Mode = Kind | 'patches'

const LAYER_TOOLS: { id: Tool; label: string; icon: typeof Brush; key: string }[] = [
  { id: 'brush', label: 'Brush: click for a dot, drag to draw', icon: Brush, key: 'b' },
  { id: 'line', label: 'Straight line: drag from end to end', icon: Slash, key: 'l' },
  { id: 'erase', label: 'Eraser', icon: Eraser, key: 'e' },
  { id: 'recolor', label: 'Repaint a whole stroke in the current paint', icon: PaintBucket, key: 'r' },
  { id: 'remove', label: 'Remove a whole stroke or spot', icon: X, key: 'x' },
  { id: 'pick', label: 'Pick a paint: from a stroke, or the best paint for that spot of the photo', icon: Pipette, key: 'i' },
]
const PATCH_TOOLS: typeof LAYER_TOOLS = [
  { id: 'repaint', label: 'Repaint a patch in the current paint; touching patches of that paint join it', icon: PaintBucket, key: 'r' },
  { id: 'split', label: 'Split: draw a line right across a patch to cut it in two, then repaint one side', icon: Scissors, key: 's' },
  { id: 'pick', label: 'Pick the best paint for a spot of the photo', icon: Pipette, key: 'i' },
]
const tools = (m: Mode) => (m === 'patches' ? PATCH_TOOLS : LAYER_TOOLS)
/** The tool a key selects in this mode, if any. */
export const toolForKey = (m: Mode, key: string) => tools(m).find((t) => t.key === key)?.id
export const defaultTool = (m: Mode): Tool => tools(m)[0].id
const TITLE: Record<Mode, string> = { lines: 'Fine lines', highlights: 'Highlights', patches: 'Patches' }

interface ToolbarProps {
  kind: Mode
  tool: Tool
  onTool: (t: Tool) => void
  sizeMm: number
  onSize: (mm: number) => void
  paint: PaintColor
  choices: PaintColor[]
  palette: Paint[]
  onPaint: (p: PaintColor) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  photo: number // 0..1, how much of the original photo shows over the work
  onPhoto: (v: number) => void
  canReset?: boolean // no Reset button without onReset
  onReset?: () => void
  onDone: () => void
}

/** Tools for drawing on one detail layer. */
export function EditToolbar(p: ToolbarProps) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
      <span className="text-sm font-semibold whitespace-nowrap">{TITLE[p.kind]}</span>
      {/* native titles: a Tooltip trigger would overwrite the items' data-state, which shows the pressed tool */}
      <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Tool" value={p.tool} onValueChange={(v) => v && p.onTool(v as Tool)}>
        {tools(p.kind).map(({ id, label, icon: Icon, key }) => (
          <ToggleGroupItem key={id} value={id} aria-label={label} title={`${label} (${key.toUpperCase()})`}><Icon /></ToggleGroupItem>
        ))}
      </ToggleGroup>
      {p.kind !== 'patches' && (
        <div className="flex w-40 items-center gap-2">
          <Label className="shrink-0">Size</Label>
          <Slider aria-label="Brush size" min={0.5} max={10} step={0.5} value={[p.sizeMm]} onValueChange={([v]) => p.onSize(v)} />
          <span className="w-12 text-right text-sm whitespace-nowrap tabular-nums text-muted-foreground">{p.sizeMm} mm</span>
        </div>
      )}
      <div className="flex w-36 items-center gap-2" title="Fade the original photo in over your work, to see details to follow">
        <Label className="shrink-0">Photo</Label>
        <Slider aria-label="Photo over the guide" min={0} max={100} step={5} value={[Math.round(p.photo * 100)]} onValueChange={([v]) => p.onPhoto(v / 100)} />
      </div>
      <Select value={p.paint.hex} onValueChange={(hex) => p.onPaint(p.choices.find((c) => c.hex === hex)!)}>
        <SelectTrigger size="sm" className="w-48" aria-label="Paint"><SelectValue /></SelectTrigger>
        <SelectContent>
          {p.choices.map((c) => (
            <SelectItem key={c.hex} value={c.hex}>
              <span className="size-3.5 shrink-0 rounded-full border border-black/20" style={{ background: c.hex }} />
              <span className="font-semibold tabular-nums">{c.label}</span>
              <span className="truncate text-muted-foreground">{paintName(c, p.palette)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Undo (Ctrl+Z)" disabled={!p.canUndo} onClick={p.onUndo}><Undo2 /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Redo (Ctrl+Shift+Z)" disabled={!p.canRedo} onClick={p.onRedo}><Redo2 /></Button>
        {p.onReset && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" disabled={!p.canReset} onClick={p.onReset}><RotateCcw />Reset</Button>
            </TooltipTrigger>
            <TooltipContent>Throw away your changes to this layer and go back to the detected one</TooltipContent>
          </Tooltip>
        )}
        <Button size="sm" onClick={p.onDone}><Check />Done</Button>
      </div>
    </div>
  )
}

interface OverlayProps {
  width: number // image pixels
  height: number
  tool: Tool
  radius: number // brush radius, image pixels
  paint: PaintColor
  layer: () => Layer // the editable layer, made on first use
  onDraw: () => void // pixels changed, redraw soon
  onCommit: (c: Change) => void // a stroke is finished
  onPick: (x: number, y: number) => void
}

/** Takes pointer input over the picture and draws into the layer. */
export function EditOverlay({ width: w, height: h, tool, radius, paint, layer, onDraw, onCommit, onPick }: OverlayProps) {
  const stroke = useRef<{ layer: Layer; before: Map<number, number>; v: number; x0: number; y0: number; x: number; y: number } | null>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const round = tool === 'brush' || tool === 'erase' || tool === 'line'

  const pos = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]
  }

  function end() {
    const s = stroke.current
    stroke.current = null
    if (!s?.before.size) return
    const idx = Int32Array.from(s.before.keys())
    recount(s.layer)
    onCommit({ kind: s.layer.kind, idx, before: Uint8Array.from(s.before.values()), after: Uint8Array.from(idx, (p) => s.layer.pixels[p]) })
  }

  return (
    <div
      className={cn('absolute inset-0 touch-none', !round && 'cursor-crosshair')}
      style={round ? { cursor: 'none' } : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return // middle drag still pans
        e.stopPropagation()
        const [x, y] = pos(e)
        if (tool === 'pick') return onPick(x, y)
        const l = layer()
        const v = tool === 'erase' || tool === 'remove' ? 0 : colorValue(l, paint)
        stroke.current = { layer: l, before: new Map(), v, x0: x, y0: y, x, y }
        if (tool === 'remove' || tool === 'recolor') {
          for (const p of strokeAt(l.pixels, w, h, x, y)) if (l.pixels[p] !== v) { stroke.current.before.set(p, l.pixels[p]); l.pixels[p] = v }
          end()
        } else {
          e.currentTarget.setPointerCapture(e.pointerId)
          segment(l.pixels, w, h, x, y, x, y, radius, v, stroke.current.before)
        }
        onDraw()
      }}
      onPointerMove={(e) => {
        const [x, y] = pos(e)
        const c = cursor.current
        if (c) Object.assign(c.style, { display: round ? 'block' : 'none', left: `${(x / w) * 100}%`, top: `${(y / h) * 100}%`, width: `${((2 * radius) / w) * 100}%` })
        const s = stroke.current
        if (!s) return
        const px = s.layer.pixels
        if (tool === 'line') {
          // redraw the line from its start: put back what the previous preview covered
          for (const [p, v] of s.before) px[p] = v
          s.before.clear()
          segment(px, w, h, s.x0, s.y0, x, y, radius, s.v, s.before)
        } else {
          segment(px, w, h, s.x, s.y, x, y, radius, s.v, s.before)
        }
        s.x = x
        s.y = y
        onDraw()
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={() => { if (cursor.current) cursor.current.style.display = 'none' }}
    >
      {/* brush outline at its real size; a min size keeps it visible when zoomed out */}
      <div ref={cursor} className="pointer-events-none absolute hidden aspect-square min-w-1.5 -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.7)]" />
    </div>
  )
}

interface PatchOverlayProps {
  width: number // image pixels
  height: number
  tool: Tool
  onRepaint: (x: number, y: number) => void
  onSplit: (points: [number, number][]) => void // freehand line, image pixels
  onPick: (x: number, y: number) => void
}

/** Pointer input for patch editing: clicks repaint or pick, a drag draws the split line (previewed as SVG). */
export function PatchOverlay({ width: w, height: h, tool, onRepaint, onSplit, onPick }: PatchOverlayProps) {
  const points = useRef<[number, number][] | null>(null)
  const preview = useRef<SVGPolylineElement>(null)
  const pos = (e: React.PointerEvent<HTMLDivElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [Math.min(w - 0.5, Math.max(0, ((e.clientX - r.left) / r.width) * w)), Math.min(h - 0.5, Math.max(0, ((e.clientY - r.top) / r.height) * h))]
  }
  const show = () => preview.current?.setAttribute('points', (points.current ?? []).map((p) => p.join(',')).join(' '))
  return (
    <div
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        const p = pos(e)
        if (tool === 'repaint') return onRepaint(...p)
        if (tool === 'pick') return onPick(...p)
        e.currentTarget.setPointerCapture(e.pointerId)
        points.current = [p]
      }}
      onPointerMove={(e) => {
        if (!points.current) return
        points.current.push(pos(e))
        show()
      }}
      onPointerUp={() => {
        const pts = points.current
        points.current = null
        show()
        if (pts && pts.length > 1) onSplit(pts)
      }}
    >
      <svg className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <polyline ref={preview} fill="none" stroke="#2b3fa0" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />
      </svg>
    </div>
  )
}
