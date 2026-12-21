import type { BoardSide } from '../stores/board'

/**
 * Wires (Epic 6). A wire connects two perf points (pads, or pins — a pin
 * always sits on a pad coordinate) on ONE side of the board (Story 6.4).
 * Colour and size are per-wire (Story 6.3); the pickers arrive with the
 * wire tool (Epic 9), so for now every new wire uses the defaults below.
 */

/** Story 6.3: wire sizes. Widths in board units (1 unit = one 0.1" pitch). */
export type WireSize = 'tiny' | 'small' | 'medium' | 'large'

export const WIRE_SIZES: Record<WireSize, number> = {
  tiny: 0.07,
  small: 0.11,
  medium: 0.16,
  large: 0.24,
}

export const DEFAULT_WIRE_SIZE: WireSize = 'medium'

/** Story 6.3: palette of 16 high-contrast colours (rainbow + black/white). */
export const WIRE_PALETTE: Readonly<Record<string, string>> = {
  black: '#15181c',
  white: '#f5f6f7',
  red: '#e0231e',
  orange: '#f28c1e',
  yellow: '#f2d21e',
  lime: '#9acd32',
  green: '#1e9e4a',
  teal: '#14b8a6',
  cyan: '#22c3ee',
  blue: '#2563eb',
  navy: '#1e3a8a',
  purple: '#8b31d9',
  magenta: '#d926a9',
  pink: '#f472b6',
  brown: '#8b5a2b',
  gray: '#8a8f98',
}

export const DEFAULT_WIRE_COLOR = 'red'

/** A wire as stored on a design. Coordinates are physical pad coords. */
export interface Wire {
  id: string
  side: BoardSide
  x1: number
  y1: number
  x2: number
  y2: number
  /** Palette key from WIRE_PALETTE. */
  color: string
  size: WireSize
}

/** Resolve a palette key to its hex (unknown keys fall back to gray). */
export function wireColorHex(color: string): string {
  return WIRE_PALETTE[color] ?? WIRE_PALETTE.gray
}

const SIZES: readonly string[] = Object.keys(WIRE_SIZES)

/** Validate one wire from a file/storage; null when malformed. */
export function normalizeWire(raw: unknown): Wire | null {
  if (!raw || typeof raw !== 'object') return null
  const w = raw as Record<string, unknown>
  if (typeof w.id !== 'string') return null
  const { x1, y1, x2, y2 } = w
  if (
    typeof x1 !== 'number' ||
    typeof y1 !== 'number' ||
    typeof x2 !== 'number' ||
    typeof y2 !== 'number'
  ) {
    return null
  }
  const side: BoardSide = w.side === 'bottom' ? 'bottom' : 'top'
  const color = typeof w.color === 'string' && w.color in WIRE_PALETTE ? w.color : DEFAULT_WIRE_COLOR
  const size = typeof w.size === 'string' && SIZES.includes(w.size) ? (w.size as WireSize) : DEFAULT_WIRE_SIZE
  return { id: w.id, side, x1, y1, x2, y2, color, size }
}