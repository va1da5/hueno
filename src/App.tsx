import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Crop as CropIcon, Download, ImageUp, Loader2, Projector as ProjectorIcon, RectangleHorizontal, RotateCw, RectangleVertical, Save, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { Toaster } from '@/components/ui/sonner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PaintList } from '@/components/PaintList.tsx'
import { SubjectEllipse, type Ellipse } from '@/components/SubjectEllipse.tsx'
import { Projector } from '@/components/Projector.tsx'
import { CropDialog } from '@/components/CropDialog.tsx'
import { CENTER_CROP, cropRect, type Crop } from '@/crop.ts'
import { Toggle } from '@/components/ui/toggle'
import type { Quad } from '@/homography.ts'
import { isHex, isWhiteOrBlack } from '@/pipeline/color.ts'
import type { PipelineInput, PipelineResult } from '@/pipeline/index.ts'
import { DEFAULT_PALETTE, MAX_COLORS, type Paint } from '@/pipeline/palettes.ts'
import { PalettePicker } from '@/PalettePicker.tsx'
import { drawFills, drawOutlines } from '@/render.ts'
import { guideSvg } from '@/svg.ts'
import { readProject, writeProject } from '@/projectStore.ts'
import { loadPalettes, storePalettes, type SavedPalette } from '@/savedPalettes.ts'

const SAMPLES = ['fjord', 'pug', 'strawberries', 'bear', 'portrait']
const CANVAS_SIZES: [number, number][] = [[20, 20], [24, 30], [30, 30], [30, 40], [40, 50], [50, 60], [50, 70], [60, 80], [70, 100]]
const LONG_SIDE = 1500 // processing resolution, px
const LABEL_FONT = '"Atkinson Hyperlegible Next Variable"'
const MAX_ZOOM = 8
const CANVAS_SHADOW = 'shadow-[0_1px_2px_rgb(0_0_0/0.35),0_10px_30px_rgb(0_0_0/0.3)]'

type PaletteMode = 'auto' | 'default' | 'custom'
type View = 'guide' | 'preview' | 'original'
type Level = 0 | 1 | 2
interface Confirm { title: string; body: string; action: string; run: () => void }
interface Guide { result: PipelineResult; palette: Paint[]; size: [number, number] }
const SETTINGS_VERSION = 1 // bump when the saved settings shape changes; older saves are then ignored

/** "Name #hex" or "#hex" per line. Returns paints, or an error message. */
function parsePalette(text: string): Paint[] | string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const paints: Paint[] = []
  for (const line of lines) {
    const hex = line.split(/\s+/).pop()!
    if (!isHex(hex)) return `"${line}" needs a color like #c8202a at the end`
    paints.push({ name: line.slice(0, -hex.length).trim(), hex: '#' + hex.replace('#', '').toLowerCase() })
  }
  if (paints.length < 2) return 'Add at least 2 colors'
  if (paints.length > MAX_COLORS) return `Use at most ${MAX_COLORS} colors`
  return paints
}

/** Crop to the canvas aspect ratio and downscale to LONG_SIDE. */
function prepare(img: ImageBitmap, widthCm: number, heightCm: number, crop: Crop): ImageData {
  const { sx, sy, sw, sh } = cropRect(img.width, img.height, widthCm / heightCm, crop)
  const scale = Math.min(1, LONG_SIDE / Math.max(sw, sh))
  const w = Math.round(sw * scale), h = Math.round(sh * scale)
  const ctx = new OffscreenCanvas(w, h).getContext('2d')!
  ctx.fillStyle = '#fff' // transparent areas are white canvas, not black
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="space-y-3">
      <h2 id={`step-${n}`} className="flex items-center gap-2.5 font-bold">
        <span className="grid size-6 place-items-center rounded-full bg-foreground text-xs text-background tabular-nums">{n}</span>
        {title}
      </h2>
      <div className="space-y-4 pl-8.5">{children}</div>
    </section>
  )
}

function Field({ label, value, htmlFor, children }: { label: string; value?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={htmlFor}>{label}</Label>
        {value && <span className="text-sm tabular-nums text-muted-foreground">{value}</span>}
      </div>
      {children}
    </div>
  )
}

function LevelToggle({ value, onChange, label }: { value: Level; onChange: (v: Level) => void; label: string }) {
  return (
    <ToggleGroup type="single" variant="outline" spacing={0} aria-label={label} className="w-full" value={String(value)} onValueChange={(v) => v && onChange(+v as Level)}>
      {['Off', 'Light', 'Strong'].map((t, i) => <ToggleGroupItem key={t} value={String(i)} className="flex-1">{t}</ToggleGroupItem>)}
    </ToggleGroup>
  )
}

export default function App() {
  const [image, setImage] = useState<ImageBitmap | null>(null)
  const [photo, setPhoto] = useState<Blob | null>(null) // the original file, kept for saving
  const [restored, setRestored] = useState(false) // no saving until the saved project is back
  const [size, setSize] = useState<[number, number]>([40, 50])
  const [paletteMode, setPaletteMode] = useState<PaletteMode>('auto')
  const [customText, setCustomText] = useState(DEFAULT_PALETTE.map((p) => `${p.name} ${p.hex}`).join('\n'))
  const [mixing, setMixing] = useState<0 | 2 | 3>(2)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saved, setSaved] = useState<SavedPalette[]>(loadPalettes)
  const [saveName, setSaveName] = useState('')
  const [numColors, setNumColors] = useState(12)
  const [minPatchMm, setMinPatchMm] = useState(5)
  const [lineWidth, setLineWidth] = useState(1)
  const [bgStrength, setBgStrength] = useState<Level>(0)
  const [smoothing, setSmoothing] = useState<Level>(0)
  const [lines, setLines] = useState<Level>(1)
  const [subject, setSubject] = useState<Ellipse>({ cx: 0.5, cy: 0.5, rx: 0.35, ry: 0.4 })
  const [output, setOutput] = useState<{ result: PipelineResult; source: ImageData } | null>(null)
  const [usedPalette, setUsedPalette] = useState<Paint[]>([]) // for recipe names in the legend
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>('guide')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [blink, setBlink] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [dragging, setDragging] = useState(false)
  const [projector, setProjector] = useState<Window | null>(null)
  const [corners, setCorners] = useState<Quad | null>(null) // projector alignment, kept between sessions
  const [align, setAlign] = useState(true)
  const [rotation, setRotation] = useState(0) // projector, quarter turns clockwise
  const [crop, setCrop] = useState<Crop>(CENTER_CROP)
  const [cropOpen, setCropOpen] = useState(false)

  const worker = useRef<Worker | null>(null)
  const pendingSource = useRef<ImageData | null>(null)
  const pendingPalette = useRef<Paint[]>([]) // applied with the result, so recipes always match the palette
  const pendingGuide = useRef<Guide | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const selRef = useRef<HTMLCanvasElement>(null)
  const lineRef = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(1) // current zoom between renders; wheel events come faster than React renders
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useEffect(() => {
    const w = new Worker(new URL('./pipeline/worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ result?: PipelineResult; error?: string }>) => {
      setBusy(false)
      if (e.data.error) return setError(e.data.error)
      setOutput({ result: e.data.result!, source: pendingSource.current! })
      setUsedPalette(pendingPalette.current)
      setSelected(new Set())
      setView('guide')
    }
    w.onerror = (e) => { setBusy(false); setError(e.message || 'Making the guide failed. Try a smaller photo.') }
    worker.current = w
    return () => w.terminate()
  }, [])

  // restore the saved project once
  useEffect(() => {
    readProject().then(async ({ photo, settings, guide }) => {
      const s = settings as Record<string, any> | undefined
      if (!(photo instanceof Blob) || s?.v !== SETTINGS_VERSION) return setRestored(true)
      setImage(await createImageBitmap(photo))
      setPhoto(photo)
      setSize(s.size); setPaletteMode(s.paletteMode); setCustomText(s.customText); setMixing(s.mixing)
      setNumColors(s.numColors); setMinPatchMm(s.minPatchMm); setLineWidth(s.lineWidth)
      setBgStrength(s.bgStrength); setSmoothing(s.smoothing); setSubject(s.subject); setLines(s.lines ?? 1)
      setSelected(new Set(s.selected)); setBlink(s.blink)
      if (s.crop) setCrop(s.crop)
      if ([0, 1, 2, 3].includes(s.rotation)) setRotation(s.rotation)
      if (Array.isArray(s.corners) && s.corners.length === 4) setCorners(s.corners)
      if (guide) pendingGuide.current = guide as Guide // attached once the photo is prepared
      else setRestored(true)
    }).catch(() => {
      toast.error('Could not open your saved painting')
      setRestored(true)
    })
  }, [])

  const save = (key: 'photo' | 'settings' | 'guide', value: unknown) =>
    writeProject(key, value).catch(() => toast.error('Could not save your work: browser storage is full or blocked', { id: 'save' }))

  const customPalette = paletteMode === 'custom' ? parsePalette(customText) : null
  const paletteSize = paletteMode === 'default' ? DEFAULT_PALETTE.length : Array.isArray(customPalette) ? customPalette.length : MAX_COLORS
  const mixOn = paletteMode !== 'auto' && mixing > 0
  const activePalette = paletteMode === 'default' ? DEFAULT_PALETTE : customPalette
  const maxColors = mixOn ? MAX_COLORS : Math.min(MAX_COLORS, paletteSize)
  const colors = Math.min(numColors, maxColors)
  const presetIdx = CANVAS_SIZES.findIndex(([w, h]) => (w === size[0] && h === size[1]) || (h === size[0] && w === size[1]))
  const sizeOk = size.every((s) => s >= 5 && s <= 300)
  const landscape = size[0] > size[1]
  // the cropped photo; a result only shows while it still matches this picture and canvas
  const prepared = useMemo(() => (image && sizeOk ? prepare(image, size[0], size[1], crop) : null), [image, size, sizeOk, crop])
  const result = output && output.source === prepared ? output.result : null
  const shownView: View = result ? view : 'original'
  const ratio = sizeOk ? size[0] / size[1] : 4 / 5

  useEffect(() => {
    const g = pendingGuide.current
    if (!g || !image) return // prepared is computed in the same render as image; null only for a bad size
    pendingGuide.current = null
    if (prepared && g.result.width === prepared.width && g.result.height === prepared.height && g.size[0] === size[0] && g.size[1] === size[1]) {
      setOutput({ result: g.result, source: prepared })
      setUsedPalette(g.palette)
    }
    setRestored(true)
  }, [image, prepared, size])

  useEffect(() => { if (restored) save('photo', photo) }, [restored, photo])
  useEffect(() => {
    if (restored) save('guide', result ? { result, palette: usedPalette, size } satisfies Guide : null)
  }, [restored, result]) // palette and size only change together with result
  useEffect(() => {
    if (!restored) return
    const t = setTimeout(() => save('settings', {
      v: SETTINGS_VERSION, size, paletteMode, customText, mixing, numColors, minPatchMm, lineWidth, bgStrength, smoothing, lines, subject, selected: [...selected], blink, corners, rotation, crop,
    }), 300)
    return () => clearTimeout(t)
  }, [restored, size, paletteMode, customText, mixing, numColors, minPatchMm, lineWidth, bgStrength, smoothing, lines, subject, selected, blink, corners, rotation, crop])

  /** Second window for the projector; the guide renders into it through a portal. */
  function toggleProjector() {
    if (projector) return projector.close()
    const w = window.open('', 'hueno-projector', 'popup,width=960,height=720')
    if (!w) return toast.error('The browser blocked the projector window. Allow pop-ups for this site.')
    w.document.title = 'Hueno projector'
    w.document.head.replaceChildren(...[...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.cloneNode(true)))
    w.addEventListener('pagehide', () => setProjector(null))
    window.addEventListener('pagehide', () => w.close())
    setAlign(true)
    setProjector(w)
  }

  function persist(next: SavedPalette[], message: string) {
    try {
      storePalettes(next)
      setSaved(next)
      toast.success(message)
    } catch {
      toast.error('Could not save: browser storage is full or blocked')
    }
  }

  function savePalette() {
    const name = saveName.trim()
    if (!name || !Array.isArray(customPalette)) return
    const run = () => persist([...saved.filter((p) => p.name !== name), { name, paints: customPalette }].sort((a, b) => a.name.localeCompare(b.name)), `Saved "${name}"`)
    if (saved.some((p) => p.name === name)) setConfirm({ title: `Replace "${name}"?`, body: 'A saved palette already has this name. Its colors will be replaced with the current ones.', action: 'Replace', run })
    else run()
  }

  function loadSaved(p: SavedPalette) {
    setCustomText(p.paints.map((c) => `${c.name} ${c.hex}`.trim()).join('\n'))
    setPaletteMode('custom')
    setSaveName(p.name)
  }

  async function load(src: Blob | string) {
    setError('')
    try {
      const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src
      setImage(await createImageBitmap(blob))
      setPhoto(blob)
      setCrop(CENTER_CROP)
      zoomRef.current = 1
      setZoom(1)
    } catch {
      setError('That file is not an image this browser can open. Try a JPG or PNG.')
    }
  }

  /** A new photo replaces the saved painting, so ask first when there is a guide. */
  function choosePhoto(src: Blob | string) {
    if (result) setConfirm({ title: 'Start a new painting?', body: 'Your current paint guide is replaced by the new photo. Download the SVG first if you want to keep it.', action: 'Start new', run: () => load(src) })
    else load(src)
  }

  function generate() {
    if (!prepared || typeof customPalette === 'string') return
    const pxPerMm = prepared.width / (size[0] * 10)
    const palette = paletteMode === 'auto' ? null : paletteMode === 'default' ? DEFAULT_PALETTE : customPalette
    const input: PipelineInput = {
      data: new Uint8ClampedArray(prepared.data), // copy: the buffer is transferred
      width: prepared.width,
      height: prepared.height,
      palette,
      mixing: mixOn ? mixing : 0,
      numColors: colors,
      minArea: Math.max(4, (minPatchMm * pxPerMm) ** 2),
      background: bgStrength ? { ...subject, strength: bgStrength } : null,
      smoothing,
      lines,
    }
    pendingPalette.current = palette ?? []
    pendingSource.current = prepared
    setBusy(true)
    setError('')
    worker.current!.postMessage(input, [input.data.buffer])
  }

  useEffect(() => {
    const [base, sel, line] = [baseRef.current, selRef.current, lineRef.current]
    if (!prepared || !base || !sel || !line) return
    let live = true
    const draw = () => {
      if (!live) return
      for (const c of [base, sel, line]) { c.width = prepared.width; c.height = prepared.height }
      const ctx = (c: HTMLCanvasElement) => c.getContext('2d')!
      if (shownView === 'original') ctx(base).putImageData(prepared, 0, 0)
      if (!result) return
      if (shownView === 'preview') drawFills(ctx(base), result, () => true)
      if (shownView === 'guide') {
        drawFills(ctx(sel), result, (c) => selected.has(c))
        drawOutlines(ctx(line), result, lineWidth, LABEL_FONT)
      }
    }
    // canvas text needs the web font loaded first
    document.fonts.load(`700 16px ${LABEL_FONT}`).then(draw, draw)
    return () => { live = false }
  }, [prepared, result, shownView, selected, lineWidth])

  const boxWidth = (z: number, aspect: number) => `calc(min(100%, calc((100dvh - 10.25rem) * ${aspect})) * ${z})`

  /** Zoom to z, keeping the point at (cx, cy) on screen still; default: the middle of the view. */
  function zoomTo(z: number, cx?: number, cy?: number) {
    const s = scroller.current, b = box.current
    if (!s || !b || !prepared) return
    z = Math.min(MAX_ZOOM, Math.max(1, z))
    const sr = s.getBoundingClientRect(), r0 = b.getBoundingClientRect()
    cx ??= sr.left + sr.width / 2
    cy ??= sr.top + sr.height / 2
    const fx = (cx - r0.left) / r0.width, fy = (cy - r0.top) / r0.height
    // resize and scroll in one go, before the next paint, so the picture doesn't wobble
    b.style.width = boxWidth(z, prepared.width / prepared.height)
    const r1 = b.getBoundingClientRect()
    s.scrollLeft += r1.left + fx * r1.width - cx
    s.scrollTop += r1.top + fy * r1.height - cy
    zoomRef.current = z
    setZoom(z)
  }

  // wheel zooms; React's onWheel is passive and could not stop the page (or Chrome's ctrl+wheel) zoom.
  // Events are summed and applied once per frame.
  useEffect(() => {
    const s = scroller.current
    if (!s) return
    let raf = 0, factor = 1, cx = 0, cy = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // pinch arrives as ctrl+wheel with small deltas; mouse wheel steps are ~100
      factor *= Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))
      cx = e.clientX
      cy = e.clientY
      raf ||= requestAnimationFrame(() => {
        zoomTo(zoomRef.current * factor, cx, cy)
        raf = 0
        factor = 1
      })
    }
    s.addEventListener('wheel', onWheel, { passive: false })
    return () => { s.removeEventListener('wheel', onWheel); cancelAnimationFrame(raf) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zoomTo reads only refs and prepared
  }, [prepared])

  function downloadSvg() {
    if (!result) return
    const url = URL.createObjectURL(new Blob([guideSvg(result, size[0], size[1], lineWidth, LABEL_FONT)], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `hueno-guide-${size[0]}x${size[1]}cm.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  const busyOrInvalid = !prepared || busy || typeof customPalette === 'string'
  const noWhiteOrBlack = mixOn && Array.isArray(activePalette) && !activePalette.some((p) => isWhiteOrBlack(p.hex))

  return (
    <TooltipProvider>
      <div className="grid h-dvh grid-cols-[18rem_minmax(0,1fr)_17rem] xl:grid-cols-[20rem_minmax(0,1fr)_20rem] grid-rows-[3.25rem_minmax(0,1fr)] bg-studio">
        <header className="col-span-3 flex items-center gap-3 border-b bg-background px-5">
          {/* three paint pots: ultramarine, cadmium red, primary yellow */}
          <svg viewBox="0 0 32 24" className="h-6 w-8" aria-hidden="true">
            <circle cx="9" cy="12" r="8" fill="#2b3fa0" stroke="#fff" strokeWidth="1.5" />
            <circle cx="16" cy="12" r="8" fill="#c8202a" stroke="#fff" strokeWidth="1.5" />
            <circle cx="23" cy="12" r="8" fill="#f5c400" stroke="#fff" strokeWidth="1.5" />
          </svg>
          <h1 className="text-[1.05rem] font-bold">Hueno</h1>
        </header>

        {/* setup */}
        <aside className="flex min-h-0 flex-col border-r bg-background">
          <div className="relative flex-1 space-y-7 overflow-y-auto px-5 py-5">
            <Step n={1} title="Photo">
              <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { if (e.target.files?.[0]) choosePhoto(e.target.files[0]); e.target.value = '' }} />
              <Button variant="outline" className="w-full" onClick={() => fileInput.current?.click()}>
                <ImageUp />{image ? 'Choose a different photo' : 'Choose a photo'}
              </Button>
              {image && <Button variant="outline" className="w-full" disabled={!sizeOk} onClick={() => setCropOpen(true)}><CropIcon />Adjust crop</Button>}
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Or try a sample</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {SAMPLES.map((s) => (
                    <Tooltip key={s}>
                      <TooltipTrigger asChild>
                        <button type="button" onClick={() => choosePhoto(`/samples/${s}.jpg`)} className="aspect-square overflow-hidden rounded-md outline-none ring-offset-2 hover:ring-2 hover:ring-input focus-visible:ring-2 focus-visible:ring-ring">
                          <img src={`/samples/${s}.jpg`} alt={`Sample: ${s}`} className="size-full object-cover" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{s[0].toUpperCase() + s.slice(1)}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              </div>
            </Step>

            <Step n={2} title="Canvas">
              <Field label="Size">
                <Select value={presetIdx >= 0 ? String(presetIdx) : 'custom'} onValueChange={(v) => {
                  const [w, h] = CANVAS_SIZES[+v]
                  setSize(landscape ? [h, w] : [w, h]) // keep the current orientation
                }}>
                  <SelectTrigger className="w-full" aria-label="Canvas size"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CANVAS_SIZES.map(([w, h], i) => <SelectItem key={i} value={String(i)}>{w} × {h} cm</SelectItem>)}
                    <SelectItem value="custom" disabled>Custom size</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="w" className="text-xs text-muted-foreground">Width, cm</Label>
                  <Input id="w" type="number" min={5} max={300} value={size[0]} onChange={(e) => setSize([+e.target.value, size[1]])} aria-invalid={size[0] < 5 || size[0] > 300} />
                </div>
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="h" className="text-xs text-muted-foreground">Height, cm</Label>
                  <Input id="h" type="number" min={5} max={300} value={size[1]} onChange={(e) => setSize([size[0], +e.target.value])} aria-invalid={size[1] < 5 || size[1] > 300} />
                </div>
                <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Orientation" value={landscape ? 'l' : 'p'} onValueChange={(v) => v && (v === 'l') !== landscape && setSize([size[1], size[0]])}>
                  <ToggleGroupItem value="p" aria-label="Portrait"><RectangleVertical /></ToggleGroupItem>
                  <ToggleGroupItem value="l" aria-label="Landscape"><RectangleHorizontal /></ToggleGroupItem>
                </ToggleGroup>
              </div>
              {!sizeOk && <p className="text-sm text-destructive">Width and height must be between 5 and 300 cm.</p>}
            </Step>

            <Step n={3} title="Paints">
              <Select value={paletteMode} onValueChange={(v) => setPaletteMode(v as PaletteMode)}>
                <SelectTrigger className="w-full" aria-label="Which paints"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Colors from the photo</SelectItem>
                  <SelectItem value="default">Standard 24-color acrylic set</SelectItem>
                  <SelectItem value="custom">My own paints</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" className="w-full" onClick={() => setPickerOpen(true)}><Camera />Pick colors from a photo</Button>

              {paletteMode === 'custom' && (
                <div className="space-y-2">
                  <Label htmlFor="paints">One paint per line: name, then color</Label>
                  <Textarea id="paints" rows={7} className="text-sm tabular-nums" value={customText} onChange={(e) => setCustomText(e.target.value)} aria-invalid={typeof customPalette === 'string'} />
                  {typeof customPalette === 'string' && <p className="text-sm text-destructive">{customPalette}</p>}
                  <div className="flex gap-2">
                    <Input aria-label="Palette name" placeholder="Name this palette" value={saveName} onChange={(e) => setSaveName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && savePalette()} />
                    <Button variant="secondary" disabled={!saveName.trim() || typeof customPalette === 'string'} onClick={savePalette}><Save />Save</Button>
                  </div>
                </div>
              )}

              {saved.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-sm text-muted-foreground">Saved palettes</p>
                  <ul className="space-y-1">
                    {saved.map((p) => (
                      <li key={p.name} className="flex items-center gap-1">
                        <button type="button" onClick={() => loadSaved(p)} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="flex shrink-0 overflow-hidden rounded-sm" aria-hidden="true">
                            {p.paints.slice(0, 8).map((c, i) => <span key={i} className="h-4 w-2" style={{ background: c.hex }} />)}
                          </span>
                          <span className="truncate">{p.name}</span>
                          <span className="sr-only">: load palette</span>
                        </button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${p.name}`} onClick={() => setConfirm({
                          title: `Delete "${p.name}"?`, body: 'This removes the saved palette from this browser.', action: 'Delete',
                          run: () => persist(saved.filter((s) => s !== p), `Deleted "${p.name}"`),
                        })}><Trash2 /></Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {paletteMode !== 'auto' && (
                <Field label="Mixing">
                  <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Mixing" className="w-full" value={String(mixing)} onValueChange={(v) => v && setMixing(+v as 0 | 2 | 3)}>
                    <ToggleGroupItem value="0" className="flex-1">None</ToggleGroupItem>
                    <ToggleGroupItem value="2" className="flex-1">2 paints</ToggleGroupItem>
                    <ToggleGroupItem value="3" className="flex-1">3 paints</ToggleGroupItem>
                  </ToggleGroup>
                  <p className="text-sm text-muted-foreground">
                    {noWhiteOrBlack ? <span className="text-destructive">Add a white or black paint to mix colors.</span> : 'Mixes always use white or black, plus your paints.'}
                  </p>
                </Field>
              )}
            </Step>

            <Step n={4} title="Detail">
              <Field label="Colors" value={String(colors)}>
                <Slider aria-label="Colors" min={2} max={maxColors} value={[colors]} onValueChange={([v]) => setNumColors(v)} />
              </Field>
              <Field label="Smallest patch" value={`${minPatchMm} mm`}>
                <Slider aria-label="Smallest patch" min={2} max={20} value={[minPatchMm]} onValueChange={([v]) => setMinPatchMm(v)} />
              </Field>
              <Field label="Smooth outlines">
                <LevelToggle label="Smooth outlines" value={smoothing} onChange={setSmoothing} />
              </Field>
              <Field label="Bring back fine lines">
                <LevelToggle label="Bring back fine lines" value={lines} onChange={setLines} />
                <p className="text-sm text-muted-foreground">Thin dark lines lost in bigger patches, like ink outlines, become a last step to paint with a fine brush.</p>
              </Field>
              <Field label="Simplify background">
                <LevelToggle label="Simplify background" value={bgStrength} onChange={setBgStrength} />
                {bgStrength > 0 && <p className="text-sm text-muted-foreground">Circle the subject on the photo; everything outside gets fewer, bigger patches.</p>}
              </Field>
            </Step>
          </div>
          <div className="space-y-2 border-t p-4">
            <Button size="lg" className="h-11 w-full text-base" disabled={busyOrInvalid} onClick={generate}>
              {busy ? <><Loader2 className="animate-spin" />Making the guide…</> : 'Make paint guide'}
            </Button>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
        </aside>

        {/* canvas */}
        <main
          className="relative flex min-h-0 min-w-0 flex-col"
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const file = e.dataTransfer.files[0]
            if (file) choosePhoto(file)
          }}
        >
          <div className="flex h-12 shrink-0 items-center gap-4 border-b bg-background px-4">
            {result ? (
              <ToggleGroup type="single" variant="outline" spacing={0} aria-label="View" value={view} onValueChange={(v) => v && setView(v as View)}>
                <ToggleGroupItem value="guide">Paint guide</ToggleGroupItem>
                <ToggleGroupItem value="preview">Finished look</ToggleGroupItem>
                <ToggleGroupItem value="original">Photo</ToggleGroupItem>
              </ToggleGroup>
            ) : (
              <span className="text-sm text-muted-foreground">
                {prepared ? 'Photo cropped to your canvas (Adjust crop to change it). Adjust the steps, then make the paint guide.' : 'Start with a photo.'}
              </span>
            )}
            {shownView === 'guide' && (
              <div className="ml-auto flex w-56 items-center gap-3">
                <Label className="shrink-0">Line width</Label>
                <Slider aria-label="Line width" min={1} max={6} value={[lineWidth]} onValueChange={([v]) => setLineWidth(v)} />
                <span className="w-10 text-right text-sm whitespace-nowrap tabular-nums text-muted-foreground">{lineWidth} px</span>
              </div>
            )}
            {result && <Button variant="outline" size="sm" className={shownView === 'guide' ? '' : 'ml-auto'} onClick={downloadSvg}><Download />Download SVG</Button>}
            {result && <Button variant="outline" size="sm" onClick={toggleProjector}><ProjectorIcon />{projector ? 'Stop projecting' : 'Project'}</Button>}
            {result && projector && (
              <>
                <Toggle variant="outline" size="sm" pressed={align} onPressedChange={setAlign}>Align corners</Toggle>
                <Button variant="outline" size="sm" onClick={() => setRotation((rotation + 1) % 4)}><RotateCw />Rotate{rotation ? ` ${rotation * 90}°` : ''}</Button>
                {align && <Button variant="ghost" size="sm" onClick={() => setCorners(null)}>Reset</Button>}
              </>
            )}
            {shownView === 'original' && bgStrength > 0 && prepared && (
              <span className="ml-auto text-sm text-muted-foreground">Drag on the photo to circle the subject</span>
            )}
          </div>

          <div
            ref={scroller}
            className={`grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-auto p-8 ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
            // drag to move around when zoomed; the subject ellipse keeps its own drag
            onPointerDown={(e) => {
              if (zoom === 1 || e.button !== 0 || (e.target as Element).closest('svg')) return
              e.currentTarget.setPointerCapture(e.pointerId)
              pan.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop }
            }}
            onPointerMove={(e) => {
              const p = pan.current
              if (!p) return
              e.currentTarget.scrollLeft = p.left - (e.clientX - p.x)
              e.currentTarget.scrollTop = p.top - (e.clientY - p.y)
            }}
            onPointerUp={() => (pan.current = null)}
          >
            {prepared ? (
              <div
                ref={box}
                className={`relative m-auto bg-white ${CANVAS_SHADOW}`}
                style={{
                  aspectRatio: `${prepared.width} / ${prepared.height}`,
                  width: boxWidth(zoom, prepared.width / prepared.height),
                  imageRendering: zoom >= 2 ? 'pixelated' : undefined, // sharp patch edges when looking closely
                }}
              >
                <canvas ref={baseRef} className="absolute inset-0 size-full" />
                <canvas ref={selRef} className={`absolute inset-0 size-full ${blink ? 'blink' : ''}`} hidden={shownView !== 'guide'} />
                <canvas ref={lineRef} className="absolute inset-0 size-full" hidden={shownView !== 'guide'} />
                {bgStrength > 0 && shownView === 'original' && <SubjectEllipse value={subject} onChange={setSubject} />}
                {busy && <div className="absolute inset-0 grid place-items-center bg-white/60"><Loader2 className="size-8 animate-spin text-foreground" aria-label="Making the guide" /></div>}
              </div>
            ) : (
              // empty state: a blank canvas in the chosen proportions
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className={`flex flex-col items-center justify-center gap-3 bg-white p-6 text-center outline-none focus-visible:ring-4 focus-visible:ring-primary ${CANVAS_SHADOW}`}
                style={{ aspectRatio: ratio, width: `min(100%, calc((100dvh - 10.25rem) * ${ratio}), 30rem)` }}
              >
                <ImageUp className="size-10 text-muted-foreground" />
                <span className="text-lg font-bold">Drop a photo here</span>
                <span className="max-w-64 text-sm text-muted-foreground">or click to choose one. It is cropped to your {size[0]} × {size[1]} cm canvas.</span>
              </button>
            )}
          </div>
          {prepared && (
            <div className="absolute right-4 bottom-4 flex items-center rounded-md border bg-background shadow-sm">
              <Button variant="ghost" size="icon-sm" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomTo(zoom / 1.5)}><ZoomOut /></Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" className="w-12 text-center text-sm tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" onClick={() => zoomTo(1)}>
                    {Math.round(zoom * 100)}%<span className="sr-only">, fit to view</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Scroll on the picture to zoom. Click to fit.</TooltipContent>
              </Tooltip>
              <Button variant="ghost" size="icon-sm" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomTo(zoom * 1.5)}><ZoomIn /></Button>
            </div>
          )}
          {dragging && <div className="pointer-events-none absolute inset-0 border-4 border-dashed border-white bg-primary/30" />}
        </main>

        {/* paints */}
        <aside className="flex min-h-0 flex-col border-l bg-background">
          {result ? (
            <PaintList result={result} palette={usedPalette} selected={selected} onSelect={setSelected} blink={blink} onBlink={setBlink} />
          ) : (
            <div className="space-y-2 px-4 py-4">
              <h2 className="font-bold">Paints</h2>
              <p className="text-sm text-muted-foreground">Each paint and mix in your guide is listed here, with its number and how much of the canvas it covers.</p>
            </div>
          )}
        </aside>
      </div>

      {cropOpen && image && (
        <CropDialog
          image={image}
          aspect={ratio}
          value={crop}
          hasGuide={!!result}
          onClose={() => setCropOpen(false)}
          onApply={(c) => { if (c.x !== crop.x || c.y !== crop.y || c.zoom !== crop.zoom) setCrop(c); setCropOpen(false) }}
        />
      )}
      {pickerOpen && (
        <PalettePicker
          onClose={() => setPickerOpen(false)}
          onUse={(paints, replace) => {
            const lines = paints.map((p) => `${p.name} ${p.hex}`)
            setCustomText((t) => (replace ? lines : [t.trim(), ...lines].filter(Boolean)).join('\n'))
            setPaletteMode('custom')
            setPickerOpen(false)
            toast.success(`${replace ? 'Replaced your paints with' : 'Added'} ${paints.length} colors`)
          }}
        />
      )}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { confirm?.run(); setConfirm(null) }}>{confirm?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {projector && result && (
        <Projector win={projector} result={result} selected={selected} blink={blink} lineWidth={lineWidth} font={LABEL_FONT} corners={corners} onCorners={setCorners} rotation={rotation} align={align} />
      )}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  )
}
