import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PipelineResult } from '@/pipeline/index.ts'
import { drawFills, drawOutlines } from '@/render.ts'
import { quadMatrix, type Quad } from '@/homography.ts'

interface Props {
  win: Window // the projector window; this renders into its body
  result: PipelineResult
  selected: Set<number>
  blink: { className: string; style?: React.CSSProperties } // from blinkAttrs
  lineWidth: number
  font: string
  corners: Quad | null // fractions of the window size; null = centered fit
  rotation: number // quarter turns clockwise
  onCorners: (q: Quad) => void
  align: boolean
  onNext: () => void // painting plan: done, next paint
  blend?: Uint8Array | null // borders to soften while wet
  outlines: boolean // false: only the selected patches, nothing else lit
  dark: boolean // black instead of white around the patches
}

/** The canvas fitted and centered in the window, as window fractions. */
function fit(aspect: number, w: number, h: number): Quad {
  const fw = Math.min(1, (h * aspect) / w) * 0.9, fh = Math.min(1, w / aspect / h) * 0.9
  const l = (1 - fw) / 2, t = (1 - fh) / 2
  return [[l, t], [l + fw, t], [l + fw, t + fh], [l, t + fh]]
}

/** Paint guide for a projector: outlines, numbers and the selected colors, warped to fit the canvas. */
export function Projector({ win, result, selected, blink, lineWidth, font, corners, onCorners, rotation, align, onNext, blend, outlines, dark }: Props) {
  const [size, setSize] = useState({ w: win.innerWidth, h: win.innerHeight })
  const selRef = useRef<HTMLCanvasElement>(null)
  const lineRef = useRef<HTMLCanvasElement>(null)

  // standing at the canvas: a key (or a presenter clicker, which sends → or PageDown) moves to the next paint
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' ', 'n', 'N'].includes(e.key)) { e.preventDefault(); onNext() }
    }
    win.addEventListener('keydown', onKey)
    return () => win.removeEventListener('keydown', onKey)
  }, [win, onNext])

  useEffect(() => {
    const onResize = () => setSize({ w: win.innerWidth, h: win.innerHeight })
    win.addEventListener('resize', onResize)
    return () => win.removeEventListener('resize', onResize)
  }, [win])

  useEffect(() => {
    const sel = selRef.current
    if (!sel) return
    if (sel.width !== result.width || sel.height !== result.height) { sel.width = result.width; sel.height = result.height }
    drawFills(sel.getContext('2d')!, result, (c) => selected.has(c))
  }, [result, selected])

  // outlines only change with the patches, not while a layer is being edited
  useEffect(() => {
    let live = true
    const draw = () => {
      const line = lineRef.current
      if (!live || !line) return
      line.width = result.width
      line.height = result.height
      drawOutlines(line.getContext('2d')!, result, lineWidth, font, blend, dark)
    }
    // canvas text needs the web font loaded in this window's document
    win.document.fonts.load(`700 16px ${font}`).then(draw, draw)
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labels change with every patch set or patch edit; layer edits keep them
  }, [win, result.labels, lineWidth, font, blend, dark])

  const aspect = result.width / result.height
  const q = corners ?? fit(rotation % 2 ? 1 / aspect : aspect, size.w, size.h)
  const px: Quad = q.map(([x, y]) => [x * size.w, y * size.h])
  // handles are wall positions; turning moves each image corner on to the next handle clockwise
  const turned: Quad = px.map((_, i) => px[(i + rotation) % 4])

  function drag(i: number, e: React.PointerEvent<HTMLDivElement>) {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const next = q.map((p) => [...p]) as Quad
    next[i] = [Math.min(1, Math.max(0, e.clientX / size.w)), Math.min(1, Math.max(0, e.clientY / size.h))]
    onCorners(next)
  }

  const toggleFullscreen = () => (win.document.fullscreenElement ? win.document.exitFullscreen() : win.document.documentElement.requestFullscreen()).catch(() => {})

  return createPortal(
    // black sends no light, so only the canvas area is lit
    <div className="fixed inset-0 overflow-hidden bg-black select-none" onDoubleClick={toggleFullscreen}>
      <div
        // dark: a faint frame shows where the canvas is while aligning
        className={`absolute top-0 left-0 ${dark ? 'bg-black' : 'bg-white'} ${dark && align ? 'outline outline-white/40' : ''}`}
        style={{ width: result.width, height: result.height, transformOrigin: '0 0', transform: `matrix3d(${quadMatrix(turned, result.width, result.height).join(',')})` }}
      >
        <canvas ref={selRef} className={`absolute inset-0 size-full ${blink.className}`} style={blink.style} />
        <canvas ref={lineRef} className="absolute inset-0 size-full" hidden={!outlines} />
      </div>
      {align && (
        <>
          <p className="absolute inset-x-0 bottom-4 text-center text-sm text-white/80">
            Move this window to the projector and double-click for full screen. Drag the corners onto the corners of your canvas. Press → or Space for the next paint.
          </p>
          {px.map(([x, y], i) => (
            <div
              key={i}
              className="absolute size-8 -translate-1/2 cursor-move touch-none rounded-full border-2 border-white bg-primary/70"
              style={{ left: x, top: y }}
              onPointerDown={(e) => drag(i, e)}
              onPointerMove={(e) => drag(i, e)}
              onDoubleClick={(e) => e.stopPropagation()}
            />
          ))}
        </>
      )}
    </div>,
    win.document.body,
  )
}
