// How selected patches blink. Named speeds instead of hertz; every speed stays under the 3 flashes per second
// photosensitivity limit (WCAG 2.3.1), and a soft fade is offered for long sessions.
import type { CSSProperties } from 'react'

export type BlinkSpeed = 'slow' | 'medium' | 'fast'
export const BLINK_SPEEDS: BlinkSpeed[] = ['slow', 'medium', 'fast']
const PERIOD: Record<BlinkSpeed, number> = { slow: 2, medium: 1, fast: 0.6 } // seconds per cycle: 0.5, 1 and 1.7 per second

/** Class and style that make an element blink (or fade) at the chosen speed; nothing when blinking is off. */
export function blinkAttrs(on: boolean, speed: BlinkSpeed, soft: boolean): { className: string; style?: CSSProperties } {
  if (!on) return { className: '' }
  return { className: soft ? 'blink-soft' : 'blink', style: { '--blink-period': `${PERIOD[speed]}s` } as CSSProperties }
}

/** Soft fade by default for people whose system asks for less motion. */
export const prefersSoft = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
