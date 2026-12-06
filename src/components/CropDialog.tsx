import { useCallback, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { CENTER_CROP, cropRect, type Crop } from '@/crop.ts'

const MAX_SIDE = 1200 // display resolution of the photo
const MAX_ZOOM = 8

interface Props {
  image: ImageBitmap
  aspect: number // canvas width / height
  value: Crop
  hasGuide: boolean
  onClose: () => void
  onApply: (c: Crop) => void
}

/** Choose which part of the photo goes on the canvas: drag the frame, zoom to make it smaller. */
export function CropDialog({ image, aspect, value, hasGuide, onClose, onApply }: Props) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const [crop, setCrop] = useState(value)
  const { width: W, height: H } = image
  const r = cropRect(W, H, aspect, crop)

  // keep the stored center where the frame really is, so dragging back from an edge responds at once
  const set = (c: Crop) => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom))
    const n = cropRect(W, H, aspect, { ...c, zoom })
    setCrop({ x: (n.sx + n.sw / 2) / W, y: (n.sy + n.sh / 2) / H, zoom })
  }

  // draw when the canvas mounts: the dialog portal mounts its content after the first effects run
  const drawPhoto = useCallback((c: HTMLCanvasElement | null) => {
    canvas.current = c
    if (!c) return
    const s = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
    c.width = Math.round(image.width * s)
    c.height = Math.round(image.height * s)
    c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height)
  }, [image])

  const pct = (v: number, of: number) => `${(v / of) * 100}%`

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Choose the part of the photo to paint</DialogTitle>
          <DialogDescription>
            Drag the frame to move it. Zoom in to paint a smaller part of the photo. The frame keeps your canvas proportions.
            {hasGuide && ' Your current paint guide is cleared, so make it again after cropping.'}
          </DialogDescription>
        </DialogHeader>

        <div className="relative mx-auto w-fit overflow-hidden rounded-md" onWheel={(e) => set({ ...crop, zoom: crop.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1) })}>
          <canvas ref={drawPhoto} className="block max-h-[55vh] max-w-full" />
          <div
            role="group"
            tabIndex={0}
            aria-label="Crop frame: drag, or use the arrow keys, to move it"
            className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] outline-none focus-visible:border-primary"
            style={{ left: pct(r.sx, W), top: pct(r.sy, H), width: pct(r.sw, W), height: pct(r.sh, H) }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y }
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d) return
              const b = canvas.current!.getBoundingClientRect()
              set({ ...crop, x: d.x + (e.clientX - d.px) / b.width, y: d.y + (e.clientY - d.py) / b.height })
            }}
            onKeyDown={(e) => {
              const step = 0.01
              const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
              if (!move) return
              e.preventDefault()
              set({ ...crop, x: crop.x + move[0], y: crop.y + move[1] })
            }}
          />
        </div>

        <div className="flex items-center gap-3">
          <Label className="shrink-0">Zoom</Label>
          <Slider aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.05} value={[crop.zoom]} onValueChange={([z]) => set({ ...crop, zoom: z })} className="max-w-72" />
          <span className="w-12 text-sm tabular-nums text-muted-foreground">{crop.zoom.toFixed(1)}×</span>
          <Button variant="ghost" size="sm" onClick={() => setCrop(CENTER_CROP)}><RotateCcw />Reset</Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onApply(crop)}>Use this crop</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
