import { useRef, useState } from 'react'
import { ImageUp, Pipette, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Toggle } from '@/components/ui/toggle'
import { PaintPot } from '@/components/PaintList.tsx'
import { cn } from '@/lib/utils'
import { applyGains, averageColor, rgbToHex, whiteBalance, type RGB } from '@/pipeline/color.ts'
import { MAX_COLORS, type Paint } from '@/pipeline/palettes.ts'

const MAX_SIDE = 1600 // working resolution of the packaging photo
const NO_GAINS: RGB = [1, 1, 1]

interface Props {
  onClose: () => void
  onUse: (paints: Paint[], replace: boolean) => void
}

/** Pick paint colors by clicking swatches on a photo of the paint set's packaging. */
export function PalettePicker({ onClose, onUse }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [hasImage, setHasImage] = useState(false)
  const [picked, setPicked] = useState<RGB[]>([]) // raw photo colors; gains apply on top
  const [gains, setGains] = useState<RGB>(NO_GAINS)
  const [settingWhite, setSettingWhite] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function load(file: File) {
    try {
      const img = await createImageBitmap(file)
      const s = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
      const c = canvas.current!
      c.width = Math.round(img.width * s)
      c.height = Math.round(img.height * s)
      c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, c.width, c.height)
      setHasImage(true)
      setError('')
    } catch {
      setError('That file is not an image this browser can open. Try a JPG or PNG.')
    }
  }

  /** Average of a small square under the pointer, to smooth out photo noise. */
  function sample(e: React.PointerEvent<HTMLCanvasElement>): RGB {
    const c = e.currentTarget, b = c.getBoundingClientRect()
    const x = Math.floor(((e.clientX - b.left) / b.width) * c.width)
    const y = Math.floor(((e.clientY - b.top) / b.height) * c.height)
    const r = Math.max(2, Math.round(c.width / 250))
    return averageColor(c.getContext('2d', { willReadFrequently: true })!.getImageData(x - r, y - r, 2 * r + 1, 2 * r + 1).data)
  }

  const hex = (raw: RGB) => rgbToHex(applyGains(raw, gains))
  const full = picked.length >= MAX_COLORS

  function pick(e: React.PointerEvent<HTMLCanvasElement>) {
    const raw = sample(e)
    if (settingWhite) {
      setGains(whiteBalance(raw))
      setSettingWhite(false)
    } else if (!full) {
      setPicked((p) => [...p, raw])
    }
  }

  const use = (replace: boolean) => onUse(picked.map((raw, i) => ({ name: `Paint ${i + 1}`, hex: hex(raw) })), replace)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Pick colors from a photo of your paints</DialogTitle>
          <DialogDescription>
            Photograph the color chart on the box, or the tubes, in daylight. Then click each color once.
          </DialogDescription>
        </DialogHeader>

        <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        {!hasImage && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex h-56 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input text-center outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ImageUp className="size-8 text-muted-foreground" />
            <span className="font-bold">Choose a photo of your paints</span>
          </button>
        )}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <div className={cn('space-y-3', !hasImage && 'hidden')}>
          <div className="flex flex-wrap items-center gap-2">
            <Toggle variant="outline" pressed={settingWhite} onPressedChange={setSettingWhite}><Pipette />Set white point</Toggle>
            {gains !== NO_GAINS && <Button variant="ghost" onClick={() => setGains(NO_GAINS)}><RotateCcw />Reset white point</Button>}
            <span className="text-sm text-muted-foreground">
              {settingWhite ? 'Click a white area of the packaging.' : 'Photo looks yellow or blue? Set the white point to correct it.'}
            </span>
            <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
              <span className="size-6 rounded-full border border-black/20" style={{ background: hover ?? 'transparent' }} aria-hidden="true" />
              <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>Different photo</Button>
            </span>
          </div>
          <canvas
            ref={canvas}
            className={cn('mx-auto block max-h-[50vh] max-w-full cursor-crosshair rounded-md', settingWhite && 'cursor-cell ring-3 ring-primary')}
            onPointerMove={(e) => setHover(rgbToHex(applyGains(sample(e), settingWhite ? NO_GAINS : gains)))}
            onPointerLeave={() => setHover(null)}
            onPointerUp={pick}
          />
          <ul className="flex min-h-10 flex-wrap gap-2" aria-label="Picked colors">
            {picked.length === 0 && <li className="text-sm text-muted-foreground">Colors you click appear here.</li>}
            {picked.map((raw, i) => (
              <li key={i} className="flex items-center gap-1 rounded-full border py-0.5 pr-0.5 pl-0.5">
                <PaintPot hex={hex(raw)} label={String(i + 1)} className="size-8 text-xs" />
                <Button variant="ghost" size="icon-xs" aria-label={`Remove color ${i + 1}`} onClick={() => setPicked((p) => p.filter((_, j) => j !== i))}><X /></Button>
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-sm tabular-nums text-muted-foreground">{picked.length} of {MAX_COLORS} colors{full && ', list is full'}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button variant="secondary" disabled={!picked.length} onClick={() => use(false)}>Add to my paints</Button>
            <Button disabled={picked.length < 2} onClick={() => use(true)}>Replace my paints</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
