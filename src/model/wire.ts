import type { BoardSide } from '../stores/board'

/**
 * Wires (Epic 6). A wire connects two perf points (pads, or pins — a pin
 * always sits on a pad coordinate) on ONE side of the board (Story 6.4).
 * Colour, size, and routing are per-wire (Stories 6.2/6.3); new wires pick
 * up the tool defaults from the wire settings bar (ui store).
 */

/** Story 6.2: routing styles. Manhattan is an L-shape (horizontal first). */
export type WireRouting = 'straight' | 'manhattan'

export const DEFAULT_WIRE_ROUTING: WireRouting = 'straight'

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
  routing: WireRouting
  /** Manhattan bend order; defaults to 'hv' when absent. */
  bend?: ManhattanBend
  /**
   * Story 6.6: an endpoint placed with right-click is a free bend point —
   * the wire routes through that pad coordinate but is NOT soldered to it.
   * Absent/false means the endpoint is a connection (joint).
   */
  via1?: boolean
  via2?: boolean
  /**
   * Story 8.8: an explicit bend point, set by dragging a Manhattan bend to a
   * new pad. When present the wire draws through it (start → mid → end) and
   * the routing/bend-order properties are dormant; changing either property
   * drops it again and the wire redraws as its L-shape.
   */
  mid?: { x: number; y: number }
}

export interface WirePoint {
  x: number
  y: number
}

/**
 * Which leg of a Manhattan (L-shaped) wire comes first: horizontal-then-
 * vertical ('hv', the default) or vertical-then-horizontal ('vh'). The user
 * toggles it while drawing with Shift+wheel, so it is stored per wire.
 */
export type ManhattanBend = 'hv' | 'vh'

export const DEFAULT_WIRE_BEND: ManhattanBend = 'hv'

/**
 * The wire's path points in physical coordinates. An explicit bend point
 * (Story 8.8, `mid`) wins: the wire draws start → mid → end. Otherwise
 * Manhattan wires run an L-shape (Story 6.2) in the wire's chosen bend
 * order; a wire whose endpoints already share a row or column is straight
 * either way.
 */
export function wirePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  routing: WireRouting,
  bend: ManhattanBend = DEFAULT_WIRE_BEND,
  mid?: { x: number; y: number },
): WirePoint[] {
  if (mid) {
    return [
      { x: x1, y: y1 },
      { x: mid.x, y: mid.y },
      { x: x2, y: y2 },
    ]
  }
  if (routing !== 'manhattan' || x1 === x2 || y1 === y2) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ]
  }
  return bend === 'vh'
    ? [
        { x: x1, y: y1 },
        { x: x1, y: y2 },
        { x: x2, y: y2 },
      ]
    : [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
      ]
}

/** The wire's path points, honouring an explicit bend point (Story 8.8). */
export function wirePoints(
  w: Pick<Wire, 'x1' | 'y1' | 'x2' | 'y2' | 'routing' | 'bend' | 'mid'>,
): WirePoint[] {
  return wirePath(w.x1, w.y1, w.x2, w.y2, w.routing, w.bend, w.mid)
}

/**
 * Story 8.7: when a placed component moves, the wire ends soldered to its
 * pins follow those pins to their new pads; every other end stays put. A
 * stretched wire redraws as a single straight segment, so its bend order and
 * any explicit bend point are dropped. Via ends are not soldered and never
 * move. `remap` maps a pad key ("x,y") as it was before the move to the pad
 * the pin that sat there now occupies.
 */
export function relocateWireEnds(
  wires: Wire[],
  remap: Map<string, { x: number; y: number }>,
): Wire[] {
  return wires.map((w) => {
    const s = w.via1 ? undefined : remap.get(`${w.x1},${w.y1}`)
    const e = w.via2 ? undefined : remap.get(`${w.x2},${w.y2}`)
    if (!s && !e) return w
    const out: Wire = {
      ...w,
      x1: s ? s.x : w.x1,
      y1: s ? s.y : w.y1,
      x2: e ? e.x : w.x2,
      y2: e ? e.y : w.y2,
      routing: 'straight',
    }
    delete out.bend
    delete out.mid
    return out
  })
}

/**
 * Whether a point lies on a wire's drawn path: collinear with — and inside
 * the bounding box of — one of the path's segments. Pad coordinates are grid
 * integers, so the collinearity test (cross product) is exact. A wire is
 * copper lying on the board, so every pad along its path that carries a pin
 * is soldered to the wire there (net rule, Epic 8 follow-up).
 */
export function pointOnPath(pts: WirePoint[], x: number, y: number): boolean {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
    if (cross !== 0) continue
    if (
      x >= Math.min(a.x, b.x) &&
      x <= Math.max(a.x, b.x) &&
      y >= Math.min(a.y, b.y) &&
      y <= Math.max(a.y, b.y)
    ) {
      return true
    }
  }
  return false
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
  // Files saved before routing existed default to straight.
  const routing: WireRouting = w.routing === 'manhattan' ? 'manhattan' : DEFAULT_WIRE_ROUTING
  // Files saved before bend existed default to horizontal-first.
  const bend: ManhattanBend | undefined =
    w.bend === 'vh' ? 'vh' : w.bend === 'hv' ? 'hv' : undefined
  // Files saved before vias existed have all endpoints connected.
  const via1 = w.via1 === true ? true : undefined
  const via2 = w.via2 === true ? true : undefined
  // Story 8.8: an explicit bend point, when the file carries a valid one.
  const m = w.mid
  const mid =
    m && typeof m === 'object' &&
    typeof (m as { x?: unknown }).x === 'number' &&
    typeof (m as { y?: unknown }).y === 'number'
      ? { x: (m as { x: number }).x, y: (m as { y: number }).y }
      : undefined
  return {
    id: w.id,
    side,
    x1,
    y1,
    x2,
    y2,
    color,
    size,
    routing,
    ...(bend ? { bend } : {}),
    ...(via1 ? { via1 } : {}),
    ...(via2 ? { via2 } : {}),
    ...(mid ? { mid } : {}),
  }
}