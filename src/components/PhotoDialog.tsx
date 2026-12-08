import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Crosshair, Eraser, Eye, ImageUp, Save, X, Moon, Droplets, RotateCcw, Sparkles, Sun, Undo2, Wand2, Waves, Grid2x2Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { autoAdjust, hueColor, hueOf, isNeutral, NEUTRAL, paletteGamut, SCHEMES, SLIDERS, THEMES, withTheme, type AdjKey, type Scheme, type BrushKind, type PhotoEdit, type Stroke } from '@/adjust.ts'
import type { Crop } from '@/crop.ts'
import { applyPhotoEdit, cropPhoto, type EditedPhoto } from '@/photo.ts'
import type { PipelineInput, PipelineResult } from '@/pipeline/index.ts'
import type { Paint } from '@/pipeline/palettes.ts'
import { drawFills } from '@/render.ts'
import { applyLook, loadLooks, lookOf, storeLooks, type Look } from '@/looks.ts'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'

const PREVIEW_SIDE = 800 // editing preview, px; the full size is made on Apply
const GUIDE_PREVIEW_SIDE = 320 // live paint preview
const THUMB_SIDE = 96
const PHOTO_WAIT = 150 // ms of calm before the photo preview is recomputed
const GUIDE_WAIT = 700 // ms of calm before the paint preview is remade

const BRUSHES: { kind: BrushKind; label: string; icon: typeof Sun; color: string; hint: string }[] = [
  { kind: 'lighter', label: 'Lighter', icon: Sun, color: '255,200,0', hint: 'Paint where the photo should be lighter' },
  { kind: 'darker', label: 'Darker', icon: Moon, color: '140,60,255', hint: 'Paint where the photo should be darker' },
  { kind: 'blur', label: 'Blur', icon: Droplets, color: '0,190,255', hint: 'Soften busy areas' },
  { kind: 'detail', label: 'More detail', icon: Grid2x2Plus, color: '0,200,90', hint: 'The guide keeps smaller patches here (faces, eyes)' },
  { kind: 'simplify', label: 'Less detail', icon: Waves, color: '255,90,60', hint: 'The guide makes bigger, simpler patches here' },
  { kind: 'erase', label: 'Eraser', icon: Eraser, color: '', hint: 'Remove painted areas' },
]

interface Props {
  image: ImageBitmap
  aspect: number
  crop: Crop
  value: PhotoEdit
  hasGuide: boolean
  palette: Paint[] | null // null: automatic colors, nothing to fit to
  mixing: 0 | 2 | 3
  pipelineInput: (p: EditedPhoto) => PipelineInput | null // settings of the next guide, for the live paint preview
  onClose: () => void
  onApply: (e: PhotoEdit) => void
}

/** Tune the photo before it becomes a guide: sliders, themes, area brushes. Not a full photo editor. */
export function PhotoDialog({ image, aspect, crop, value, hasGuide, palette, mixing, pipelineInput, onClose, onApply }: Props) {
  const [edit, setEdit] = useState(value)
  const [brush, setBrush] = useState<BrushKind | null>(null)
  const [brushPct, setBrushPct] = useState(8) // diameter, % of the picture width
  const [strength, setStrength] = useState(60)
  const [compare, setCompare] = useState(false)
  const [grey, setGrey] = useState(false)
  const [guideOn, setGuideOn] = useState(true)
  const [pick, setPick] = useState<'keep' | 'harmony' | null>(null) // next click on the photo picks this hue
  const [room, setRoom] = useState<ImageBitmap | null>(null) // a photo of the room, to take the two colors from
  const [roomTarget, setRoomTarget] = useState<'dark' | 'light'>('dark')
  const [looks, setLooks] = useState<Look[]>(loadLooks)
  const [lookName, setLookName] = useState<string | null>(null) // naming a new look
  const roomInput = useRef<HTMLInputElement | null>(null)
  const ring = useRef<HTMLDivElement | null>(null) // brush outline, moved directly: no re-render per pointer move
  const drawing = useRef<Stroke | null>(null)
  const maskCanvas = useRef<HTMLCanvasElement | null>(null)
  const liveCanvas = useRef<HTMLCanvasElement | null>(null)
  const guideWorker = useRef<Worker | null>(null)
  const guideCanvas = useRef<HTMLCanvasElement | null>(null)

  const base = useMemo(() => cropPhoto(image, aspect, crop, PREVIEW_SIDE), [image, aspect, crop])
  // debounced: dragging a slider only moves the slider; the photo follows once it rests
  const [shown, setShown] = useState(edit)
  useEffect(() => {
    const t = setTimeout(() => setShown(edit), PHOTO_WAIT)
    return () => clearTimeout(t)
  }, [edit])
  const edited = useMemo(() => applyPhotoEdit(base, shown), [base, shown])
  const set = (e: Partial<PhotoEdit>) => setEdit((old) => ({ ...old, ...e }))
  const setAdj = (k: AdjKey, v: number) => setEdit((old) => ({ ...old, adj: { ...old.adj, [k]: v } }))

  // the dialog portal mounts the canvas after the first effects run: `mounted` redraws then
  const photoCanvas = useRef<HTMLCanvasElement | null>(null)
  const [mounted, setMounted] = useState(false)
  const onPhotoCanvas = useCallback((c: HTMLCanvasElement | null) => { photoCanvas.current = c; setMounted(!!c) }, [])
  useEffect(() => {
    const c = photoCanvas.current
    if (!c) return
    c.width = base.image.width
    c.height = base.image.height
    c.getContext('2d')!.putImageData(compare ? base.image : edited.image, 0, 0)
    const live = liveCanvas.current
    if (live && !drawing.current) live.getContext('2d')!.clearRect(0, 0, live.width, live.height) // the finished stroke's trail, now in the photo
  }, [mounted, base, edited, compare])

  // painted areas, tinted per brush, while a brush is chosen
  useEffect(() => {
    const c = maskCanvas.current, m = edited.masks
    if (!c) return
    const { width: w, height: h } = base.image
    c.width = w
    c.height = h
    if (!m || !brush) return
    const img = c.getContext('2d')!.createImageData(w, h)
    for (const b of BRUSHES) {
      if (b.kind === 'erase') continue
      const mask = m[b.kind], [r, g, bl] = b.color.split(',').map(Number)
      for (let p = 0; p < mask.length; p++) if (mask[p] > 0.02) img.data.set([r, g, bl, Math.round(mask[p] * 110)], p * 4)
    }
    c.getContext('2d')!.putImageData(img, 0, 0)
  }, [base, edited, brush])

  // live paint preview: the real guide maker at low resolution, in one worker kept for the dialog, remade after a longer pause
  useEffect(() => {
    if (!guideOn) return
    const w = new Worker(new URL('../pipeline/worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ result?: PipelineResult }>) => {
      const r = e.data.result, c = guideCanvas.current
      if (!r || !c) return
      c.width = r.width
      c.height = r.height
      drawFills(c.getContext('2d')!, r, () => true)
    }
    guideWorker.current = w
    return () => { w.terminate(); guideWorker.current = null }
  }, [guideOn])
  useEffect(() => {
    if (!guideOn) return
    const t = setTimeout(() => {
      const input = pipelineInput(applyPhotoEdit(cropPhoto(image, aspect, crop, GUIDE_PREVIEW_SIDE), shown))
      if (input) guideWorker.current?.postMessage(input, [input.data.buffer]) // results come back in order; the last one stays
    }, GUIDE_WAIT - PHOTO_WAIT)
    return () => clearTimeout(t)
  }, [guideOn, shown, image, aspect, crop, pipelineInput])

  // theme thumbnails are made once; re-renders only copy them onto their canvases
  const thumbSrc = useMemo(() => cropPhoto(image, aspect, crop, THUMB_SIDE), [image, aspect, crop])
  const thumbs = useMemo(() => {
    const src = thumbSrc
    return new Map([null, ...THEMES.map((t) => t.id)].map((id) => {
      return [id, applyPhotoEdit(src, withTheme(NEUTRAL, id)).image]
    }))
  }, [thumbSrc])
  const lookThumbs = useMemo(() => looks.map((l) => applyPhotoEdit(thumbSrc, l.edit).image), [looks, thumbSrc])
  const putImage = (img: ImageData | undefined) => (c: HTMLCanvasElement | null) => {
    if (!c || !img) return
    c.width = img.width
    c.height = img.height
    c.getContext('2d')!.putImageData(img, 0, 0)
  }
  const drawThumb = (themeId: string | null) => (c: HTMLCanvasElement | null) => {
    const img = thumbs.get(themeId)
    if (!c || !img) return
    c.width = img.width
    c.height = img.height
    c.getContext('2d')!.putImageData(img, 0, 0)
  }

  // the stroke being drawn shows as a tinted trail; the photo is recomputed once it is finished
  const drawLive = (st: Stroke) => {
    const c = liveCanvas.current
    if (!c) return
    c.width = base.image.width
    c.height = base.image.height
    const ctx = c.getContext('2d')!
    const color = BRUSHES.find((b) => b.kind === st.kind)!.color || '255,255,255'
    ctx.strokeStyle = `rgba(${color},${0.25 + st.strength * 0.35})`
    ctx.lineWidth = st.size * base.map.scale
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i < st.points.length; i += 2) {
      const [x, y] = base.map.toLocal(st.points[i], st.points[i + 1])
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    if (st.points.length === 2) ctx.lineTo(...base.map.toLocal(st.points[0] + 1e-6, st.points[1]))
    ctx.stroke()
  }

  // pointer position in full-photo fractions
  const toPhoto = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return base.map.fromLocal(((e.clientX - rect.left) / rect.width) * base.image.width, ((e.clientY - rect.top) / rect.height) * base.image.height)
  }
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pick && e.button === 0) {
      const rect = e.currentTarget.getBoundingClientRect(), { width: w, height: h, data } = base.image
      const x = Math.min(w - 1, Math.floor(((e.clientX - rect.left) / rect.width) * w)), y = Math.min(h - 1, Math.floor(((e.clientY - rect.top) / rect.height) * h))
      const hue = Math.round(hueOf([data[(y * w + x) * 4], data[(y * w + x) * 4 + 1], data[(y * w + x) * 4 + 2]]))
      if (pick === 'keep') set({ keep: { range: edit.keep?.range ?? 25, hue } })
      else set({ harmony: { scheme: edit.harmony?.scheme ?? 'complementary', amount: edit.harmony?.amount ?? 60, hue } })
      setPick(null)
      return
    }
    if (!brush || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const s: Stroke = { kind: brush, size: ((brushPct / 100) * base.image.width) / base.map.scale, strength: brush === 'erase' ? 1 : strength / 100, points: toPhoto(e) }
    drawing.current = s
    drawLive(s)
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (ring.current) {
      ring.current.style.left = `${e.clientX - rect.left}px`
      ring.current.style.top = `${e.clientY - rect.top}px`
      ring.current.hidden = false
    }
    const s = drawing.current
    if (!s) return
    const next = { ...s, points: [...s.points, ...toPhoto(e)] }
    drawing.current = next
    drawLive(next)
  }
  const onUp = () => {
    const s = drawing.current
    if (!s) return
    drawing.current = null
    setEdit((old) => ({ ...old, strokes: [...old.strokes, s] }))
  }
  const undo = () => set({ strokes: edit.strokes.slice(0, -1) })

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); setEdit((old) => ({ ...old, strokes: old.strokes.slice(0, -1) })) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  const groups = ['Light', 'Color', 'Detail'] as const

  function saveLooks(next: Look[], message: string) {
    try {
      storeLooks(next)
      setLooks(next)
      toast.success(message)
    } catch {
      toast.error('Could not save: this browser\'s storage is full or blocked')
    }
  }

  async function chooseRoom(f: File) {
    try { setRoom(await createImageBitmap(f)) } catch { toast.error('That file is not an image this browser can open') }
  }
  const drawRoom = useCallback((c: HTMLCanvasElement | null) => {
    if (!c || !room) return
    const k = Math.min(1, 600 / Math.max(room.width, room.height))
    c.width = Math.round(room.width * k)
    c.height = Math.round(room.height * k)
    c.getContext('2d')!.drawImage(room, 0, 0, c.width, c.height)
  }, [room])
  const pickRoom = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget, rect = c.getBoundingClientRect()
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * c.width), y = Math.floor(((e.clientY - rect.top) / rect.height) * c.height)
    // average a small spot: one pixel of a photo is noisy
    const d = c.getContext('2d')!.getImageData(Math.max(0, x - 2), Math.max(0, y - 2), 5, 5).data
    const sum = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k]
    const hex = '#' + sum.map((v) => Math.round(v / (d.length / 4)).toString(16).padStart(2, '0')).join('')
    set({ duo: { ...(edit.duo ?? { dark: '#000000', light: '#ffffff', amount: 100 }), [roomTarget]: hex } })
    setRoomTarget(roomTarget === 'dark' ? 'light' : 'dark') // usually both are wanted: dark, then light
  }
  const pickButton = (what: 'keep' | 'harmony') => (
    <Button variant={pick === what ? 'default' : 'outline'} size="sm" onClick={() => { setPick(pick === what ? null : what); setBrush(null) }} title="Click a color in the photo">
      <Crosshair />{pick === what ? 'Click the photo…' : 'Pick on photo'}
    </Button>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Adjust the photo</DialogTitle>
          <DialogDescription>
            Tune light and color for the painting you want, or paint areas lighter, darker, blurrier or with more or less detail. Your original photo is kept; change this any time.
            {hasGuide && ' Your current paint guide is cleared, so make it again after adjusting.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-3 self-start md:sticky md:top-0">
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup type="single" variant="outline" size="sm" spacing={0} aria-label="Area brush" value={brush ?? ''} onValueChange={(v) => { setBrush((v || null) as BrushKind | null); setPick(null) }}>
                {BRUSHES.map((b) => (
                  <ToggleGroupItem key={b.kind} value={b.kind} title={b.hint} aria-label={b.label}>
                    <b.icon />{b.kind !== 'erase' && <span className="hidden lg:inline">{b.label}</span>}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button variant="outline" size="sm" onClick={undo} disabled={!edit.strokes.length} title="Undo the last stroke (Ctrl+Z)"><Undo2 />Undo</Button>
            </div>
            {brush && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <div className="flex w-48 items-center gap-2"><span className="text-muted-foreground">Size</span><Slider aria-label="Brush size" min={1} max={40} value={[brushPct]} onValueChange={([v]) => setBrushPct(v)} /></div>
                {brush !== 'erase' && <div className="flex w-48 items-center gap-2"><span className="text-muted-foreground">Strength</span><Slider aria-label="Brush strength" min={10} max={100} step={5} value={[strength]} onValueChange={([v]) => setStrength(v)} /></div>}
                <span className="text-muted-foreground">{BRUSHES.find((b) => b.kind === brush)!.hint}</span>
              </div>
            )}

            <div
              className={`relative mx-auto w-fit touch-none overflow-hidden rounded-md ${brush ? 'cursor-none' : pick ? 'cursor-crosshair' : ''}`}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => ring.current && (ring.current.hidden = true)}
            >
              <canvas ref={onPhotoCanvas} className="block max-h-[60vh] max-w-full" style={grey ? { filter: 'grayscale(1)' } : undefined} />
              <canvas ref={maskCanvas} className="pointer-events-none absolute inset-0 size-full" hidden={compare} />
              <canvas ref={liveCanvas} className="pointer-events-none absolute inset-0 size-full" />
              {brush && (
                <div
                  ref={ring} hidden
                  className="pointer-events-none absolute rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
                  style={{ width: `${brushPct}%`, aspectRatio: '1', transform: 'translate(-50%, -50%)' }}
                />
              )}
              {compare && <span className="absolute top-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Original</span>}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Button variant="outline" size="sm" onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)}
                onKeyDown={(e) => e.key === ' ' && setCompare(true)} onKeyUp={() => setCompare(false)}>
                <Eye />Hold to see the original
              </Button>
              <div className="flex items-center gap-2">
                <Switch id="adj-grey" checked={grey} onCheckedChange={setGrey} />
                <Label htmlFor="adj-grey" title="Judge light and dark without color, like squinting">Value check (grey)</Label>
              </div>
            </div>
          </div>

          <div className="space-y-5 text-sm">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Switch id="adj-guide" checked={guideOn} onCheckedChange={setGuideOn} />
                <Label htmlFor="adj-guide">Paint preview</Label>
              </div>
              {guideOn && <canvas ref={guideCanvas} className="w-full rounded-md border bg-white" style={{ aspectRatio: `${aspect}` }} title="Roughly how the paint guide will look" />}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Themes</h3>
                <Button variant="ghost" size="sm" onClick={() => set({ adj: { ...edit.adj, ...autoAdjust(base.image.data) } })} title="Starting values from the photo: black point, exposure, color balance"><Wand2 />Auto</Button>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[null, ...THEMES.map((t) => t.id)].map((id) => (
                  <button key={id ?? 'none'} type="button" aria-pressed={edit.theme === id} title={THEMES.find((t) => t.id === id)?.name ?? 'No theme'}
                    className={`rounded-md p-0.5 text-center text-[10px] leading-tight ${edit.theme === id ? 'ring-2 ring-primary' : 'hover:bg-muted'}`}
                    onClick={() => setEdit((old) => withTheme(old, id))}>
                    <canvas ref={drawThumb(id)} className="aspect-square w-full rounded object-cover" />
                    <span className="block truncate">{THEMES.find((t) => t.id === id)?.name ?? 'None'}</span>
                  </button>
                ))}
                {looks.map((l, i) => (
                  <div key={l.name} className="group relative">
                    <button type="button" title={`Your look: ${l.name}`} className="w-full rounded-md p-0.5 text-center text-[10px] leading-tight hover:bg-muted" onClick={() => setEdit((old) => applyLook(old, l))}>
                      <canvas ref={putImage(lookThumbs[i])} className="aspect-square w-full rounded object-cover" />
                      <span className="block truncate">{l.name}</span>
                    </button>
                    <button type="button" aria-label={`Delete look ${l.name}`} className="absolute -top-1 -right-1 hidden rounded-full border bg-background p-0.5 group-focus-within:block group-hover:block"
                      onClick={() => saveLooks(looks.filter((x) => x !== l), `Deleted ${l.name}`)}><X className="size-3" /></button>
                  </div>
                ))}
              </div>
              {lookName === null ? (
                <Button variant="outline" size="sm" className="w-full" disabled={isNeutral(lookOf(edit))} onClick={() => setLookName('')} title="Keep these settings as your own theme, for any photo"><Save />Save this look</Button>
              ) : (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const name = lookName.trim(); if (!name) return; saveLooks([...looks.filter((x) => x.name !== name), { name, edit: lookOf(edit) }], `Saved look ${name}`); setLookName(null) }}>
                  <Input autoFocus aria-label="Name of the look" placeholder="Name, e.g. Living room" value={lookName} maxLength={30} onChange={(e) => setLookName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setLookName(null))} />
                  <Button type="submit" size="sm" disabled={!lookName.trim()}>Save</Button>
                </form>
              )}
            </div>

            {groups.map((g) => (
              <div key={g} className="space-y-2.5">
                <h3 className="font-semibold">{g}</h3>
                {SLIDERS.filter((s) => s.group === g).map((s) => (
                  <div key={s.key} className="space-y-1" title={s.hint}>
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`adj-${s.key}`} className="font-normal" onDoubleClick={() => setAdj(s.key, 0)}>{s.label}</Label>
                      <span className="flex items-center gap-1 tabular-nums text-muted-foreground">
                        {s.key === 'hue' ? `${Math.round(edit.adj.hue * 1.8)}°` : edit.adj[s.key]}
                        <button type="button" aria-label={`Reset ${s.label}`} className={`rounded p-0.5 hover:bg-muted ${edit.adj[s.key] ? '' : 'invisible'}`} onClick={() => setAdj(s.key, 0)}><RotateCcw className="size-3" /></button>
                      </span>
                    </div>
                    <Slider id={`adj-${s.key}`} aria-label={s.label} min={-100} max={100} value={[edit.adj[s.key]]} onValueChange={([v]) => setAdj(s.key, v)} onDoubleClick={() => setAdj(s.key, 0)} />
                  </div>
                ))}
              </div>
            ))}

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Switch id="adj-duo" checked={!!edit.duo} onCheckedChange={(on) => set({ duo: on ? { dark: '#000000', light: '#ffffff', amount: 100 } : null })} />
                <Label htmlFor="adj-duo">Two colors</Label>
              </div>
              <p className="text-muted-foreground">Redraws the photo in your own dark and light color, for example to match a room. Black and white gives a classic black & white photo.</p>
              {edit.duo && (
                <>
                  <div className="flex items-end gap-2">
                    {(['dark', 'light'] as const).map((k) => (
                      <label key={k} className="flex flex-1 items-center gap-2 rounded-md border p-1.5">
                        <input type="color" value={edit.duo![k]} onChange={(e) => set({ duo: { ...edit.duo!, [k]: e.target.value } })} className="size-7 cursor-pointer rounded border-0 bg-transparent p-0" />
                        <span>{k === 'dark' ? 'Dark' : 'Light'}</span>
                      </label>
                    ))}
                    <Button variant="outline" size="icon" aria-label="Swap dark and light" title="Swap dark and light (negative look)" onClick={() => set({ duo: { ...edit.duo!, dark: edit.duo!.light, light: edit.duo!.dark } })}><ArrowLeftRight /></Button>
                  </div>
                  <div className="h-3 rounded" style={{ background: `linear-gradient(to right, ${edit.duo.dark}, ${edit.duo.light})` }} aria-hidden="true" />
                  <input ref={roomInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { if (e.target.files?.[0]) chooseRoom(e.target.files[0]); e.target.value = '' }} />
                  {!room ? (
                    <Button variant="outline" size="sm" className="w-full" onClick={() => roomInput.current?.click()}><ImageUp />Take colors from a room photo</Button>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <ToggleGroup type="single" variant="outline" size="sm" spacing={0} aria-label="Color to pick" value={roomTarget} onValueChange={(v) => v && setRoomTarget(v as 'dark' | 'light')}>
                          <ToggleGroupItem value="dark">Pick dark</ToggleGroupItem>
                          <ToggleGroupItem value="light">Pick light</ToggleGroupItem>
                        </ToggleGroup>
                        <Button variant="ghost" size="sm" onClick={() => setRoom(null)}>Close</Button>
                      </div>
                      <canvas ref={drawRoom} onClick={pickRoom} className="w-full cursor-crosshair rounded-md" title="Click a color: a wall, sofa or curtain" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between"><Label htmlFor="adj-duo-amount" className="font-normal">Amount</Label><span className="tabular-nums text-muted-foreground">{edit.duo.amount}%</span></div>
                    <Slider id="adj-duo-amount" aria-label="Two colors amount" min={0} max={100} step={5} value={[edit.duo.amount]} onValueChange={([v]) => set({ duo: { ...edit.duo!, amount: v } })} />
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Switch id="adj-keep" checked={!!edit.keep} onCheckedChange={(on) => { set({ keep: on ? { hue: 30, range: 25 } : null }); setPick(on ? 'keep' : null); if (on) setBrush(null) }} />
                <Label htmlFor="adj-keep">Keep one color</Label>
              </div>
              <p className="text-muted-foreground">Everything turns grey except one color you pick, like a red scarf. Bold, and needs few paints.</p>
              {edit.keep && (
                <>
                  <div className="flex items-center gap-2">
                    <span className="size-7 shrink-0 rounded border" style={{ background: hueColor(edit.keep.hue) }} aria-label="Kept color" />
                    {pickButton('keep')}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between"><Label htmlFor="adj-keep-range" className="font-normal">How similar colors stay</Label><span className="tabular-nums text-muted-foreground">±{edit.keep.range}°</span></div>
                    <Slider id="adj-keep-range" aria-label="Kept color range" min={5} max={90} step={5} value={[edit.keep.range]} onValueChange={([v]) => set({ keep: { ...edit.keep!, range: v } })} />
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Switch id="adj-harmony" checked={!!edit.harmony} onCheckedChange={(on) => set({ harmony: on ? { hue: 40, scheme: 'complementary', amount: 60 } : null })} />
                <Label htmlFor="adj-harmony">Color harmony</Label>
              </div>
              <p className="text-muted-foreground">Nudges all colors toward a color scheme around one color, so the painting feels designed.</p>
              {edit.harmony && (
                <>
                  <ToggleGroup type="single" variant="outline" size="sm" spacing={0} aria-label="Color scheme" className="w-full" value={edit.harmony.scheme} onValueChange={(v) => v && set({ harmony: { ...edit.harmony!, scheme: v as Scheme } })}>
                    {SCHEMES.map((x) => <ToggleGroupItem key={x.id} value={x.id} title={x.hint} className="flex-1">{x.name}</ToggleGroupItem>)}
                  </ToggleGroup>
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {SCHEMES.find((x) => x.id === edit.harmony!.scheme)!.anchors.map((d) => <span key={d} className="h-4 flex-1 rounded" style={{ background: hueColor(edit.harmony!.hue + d) }} />)}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between"><Label htmlFor="adj-harmony-hue" className="font-normal">Main color</Label>{pickButton('harmony')}</div>
                    <input id="adj-harmony-hue" type="range" min={0} max={359} value={Math.round(edit.harmony.hue)} onChange={(e) => set({ harmony: { ...edit.harmony!, hue: +e.target.value } })}
                      className="h-3 w-full cursor-pointer appearance-none rounded" style={{ background: `linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => hueColor(i * 30)).join(',')})` }} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between"><Label htmlFor="adj-harmony-amount" className="font-normal">Strength</Label><span className="tabular-nums text-muted-foreground">{edit.harmony.amount}%</span></div>
                    <Slider id="adj-harmony-amount" aria-label="Harmony strength" min={0} max={100} step={5} value={[edit.harmony.amount]} onValueChange={([v]) => set({ harmony: { ...edit.harmony!, amount: v } })} />
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Switch id="adj-tones" checked={!!edit.tones} onCheckedChange={(on) => set({ tones: on ? 5 : null })} />
                <Label htmlFor="adj-tones">Fewer tones</Label>
              </div>
              <p className="text-muted-foreground">Only a few light levels, like a poster: big, bold patches that are easy to paint.</p>
              {!!edit.tones && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between"><Label htmlFor="adj-tones-n" className="font-normal">Light levels</Label><span className="tabular-nums text-muted-foreground">{edit.tones}</span></div>
                  <Slider id="adj-tones-n" aria-label="Light levels" min={2} max={8} value={[edit.tones]} onValueChange={([v]) => set({ tones: v })} />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Switch id="adj-fit" checked={!!edit.fit} disabled={!palette} onCheckedChange={(on) => set({ fit: on && palette ? paletteGamut(palette, mixing) : null })} />
                <Label htmlFor="adj-fit"><Sparkles className="size-4" />Fit my paints</Label>
              </div>
              <p className="text-muted-foreground">
                {palette ? 'Brings colors your paints cannot mix (neon, very strong greens) back to ones they can, so the guide does not pick the wrong paint.' : 'Choose your paints in step 3 to use this.'}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="sticky -bottom-4 z-10 gap-2 bg-muted sm:justify-between">
          <Button variant="ghost" disabled={isNeutral(edit)} onClick={() => setEdit(NEUTRAL)}><RotateCcw />Reset all</Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={() => onApply(edit)}>Apply</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
