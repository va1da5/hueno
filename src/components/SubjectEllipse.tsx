import { useRef } from 'react'
import type { Background } from '@/pipeline/index.ts'

export type Ellipse = Omit<Background, 'strength'>

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Dims everything outside the subject ellipse; drag to draw a new one. */
export function SubjectEllipse({ value: { cx, cy, rx, ry }, onChange }: { value: Ellipse; onChange: (e: Ellipse) => void }) {
  const start = useRef<number[] | null>(null)
  const pos = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)]
  }
  return (
    <svg
      className="absolute inset-0 size-full cursor-crosshair touch-none"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-label="Subject area: drag to draw an ellipse around the subject"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = pos(e) }}
      onPointerUp={() => (start.current = null)}
      onPointerMove={(e) => {
        if (!start.current) return
        const [x0, y0] = start.current, [x1, y1] = pos(e)
        onChange({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: Math.max(0.02, Math.abs(x1 - x0) / 2), ry: Math.max(0.02, Math.abs(y1 - y0) / 2) })
      }}
    >
      <mask id="subject-mask">
        <rect width="1" height="1" fill="white" />
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="black" />
      </mask>
      <rect width="1" height="1" fill="rgb(0 0 0 / 0.5)" mask="url(#subject-mask)" />
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="white" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
