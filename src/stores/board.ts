import type { LibraryComponent } from '../model/component'
import type { Wire } from '../model/wire'

/**
 * Board geometry defaults and types.
 *
 * These are plain constants/factories (not a Pinia store) because each open
 * design owns its own board state inside the workspace store. See Story 3.3
 * for the default size: 27 pads tall by 36 pads wide on a 0.1" pitch.
 */

/** Which side of the perfboard a component lives on (Story 5.1). */
export type BoardSide = 'top' | 'bottom'

/** Quarter-turns, clockwise. */
export type Rotation = 0 | 1 | 2 | 3

/**
 * A component instance placed on a design's board. x/y are physical pad
 * coordinates (top-side frame, Story 3.2); the bottom pane mirrors them for
 * display. Identity is `id`; `guid` points at the library definition.
 */
export interface PlacedComponent {
  id: string
  guid: string
  side: BoardSide
  x: number
  y: number
  rotation: Rotation
  /**
   * Story 5.4: this instance's reference designator (U0, R1, …), assigned
   * at placement. Empty for instances saved before designators existed;
   * the board then falls back to showing the library name.
   */
  ref: string
  /**
   * Story 5.5: this instance's name — unique to the placement (not the
   * library), populated with the part's name at placement and editable
   * from the component list. Empty for instances saved before names
   * existed; views then fall back to the library part name.
   */
  name: string
}

export interface BoardState {
  height: number // pads tall
  width: number // pads wide
  // Pad coordinates of the board's top-left pad. Grows negative when the
  // board expands left/up, so the pad grid always covers
  // [originX, originX + width - 1] x [originY, originY + height - 1].
  originX: number
  originY: number
  components: PlacedComponent[]
  /**
   * Story 12.3: the empty margin drawn around the pad field, in pad pitches,
   * per side. Rendering only — pad coordinates, snapping and auto-expansion
   * ignore it. Defaults to 1.5 everywhere, the margin boards have always
   * drawn, so existing designs render identically.
   */
  border: BoardBorder
  /** Story 12.4: the board's hole spacing (pad pitch) in inches; default 0.1. */
  pitch: number
  /**
   * Story 12.5: which sides of the board carry pads. Both true is the
   * default (today's behaviour); a false side draws a plain body with no
   * pads, and pads, pins and wires cannot attach there — placements and
   * wire clicks on that side are refused. Per design; true for designs
   * saved before the setting existed.
   */
  padsTop: boolean
  padsBottom: boolean
  /**
   * Master display toggle for the pad holes (follow-up to Story 12.5): on
   * (default) holes render on BOTH sides regardless of the pad-side
   * settings; off hides them everywhere. Purely visual — the pad sides still
   * decide where parts may be placed. True for designs saved before it
   * existed.
   */
  showHoles: boolean
  /**
   * Story 12.1: freeze the board's current size. While true, placing a
   * component whose pins would land off an edge does NOT grow the board —
   * the component commits where it was clicked, hanging off the edge.
   * Explicit resizes (the Story 9.4 size inputs / resize arrows, Story 12.2
   * presets) still apply — the lock guards automatic growth only. Per
   * design; false for designs saved before the lock existed.
   */
  lockSize: boolean
  /**
   * Story 12.8: the board's template id. Empty (the default) is the plain
   * perfboard - the full rectangle of pads. A breadboard template id
   * (see model/boardTemplates) makes the board run that template: its hole
   * layout, its internal connections, and its fixed size. An unknown id
   * resolves as the plain perfboard, so a renamed template degrades, never
   * crashes.
   */
  template: string
  /**
   * Story 12.6: the board's display name. Empty (the first board, and
   * anything saved before multi-board existed) means "show the design's
   * title" — the first board is named after the design and its name field
   * stays hidden. Added boards default to the design title plus an
   * incrementing number and show an editable name field.
   */
  name: string
  /**
   * Story 12.6: the board's wires. Wires moved from the design into the
   * board so each board owns its whole contents; a wire whose ends sit on
   * two different boards is a cross-board wire (Story 12.6's decided
   * cross-board wiring) and lives in the design's cross-board net list
   * instead of either board's.
   */
  wires: Wire[]
}

/** Story 12.3: the drawn margin around the pad field, one value per side. */
export interface BoardBorder {
  top: number
  right: number
  bottom: number
  left: number
}

export const DEFAULT_BOARD_HEIGHT = 27
export const DEFAULT_BOARD_WIDTH = 36
/**
 * Story 12.4: the board's hole spacing (pad pitch) in inches. Geometry is
 * modelled in pad pitches everywhere, so the pitch drives the physical
 * read-outs (Settings' inch display) and says what grid the board really
 * is; designs saved before it existed load as the 0.1" default.
 */
export const DEFAULT_BOARD_PITCH = 0.1
/** Story 12.3: the classic margin — the look boards have always drawn. */
export const DEFAULT_BOARD_BORDER = 1.5

function defaultBorder(): BoardBorder {
  return {
    top: DEFAULT_BOARD_BORDER,
    right: DEFAULT_BOARD_BORDER,
    bottom: DEFAULT_BOARD_BORDER,
    left: DEFAULT_BOARD_BORDER,
  }
}

export function createDefaultBoard(): BoardState {
  return {
    height: DEFAULT_BOARD_HEIGHT,
    width: DEFAULT_BOARD_WIDTH,
    originX: 0,
    originY: 0,
    components: [],
    border: defaultBorder(),
    pitch: DEFAULT_BOARD_PITCH,
    padsTop: true,
    padsBottom: true,
    showHoles: true,
    lockSize: false,
    template: '',
    name: '',
    wires: [],
  }
}

/**
 * Story 12.6: the name a newly added board gets — the design title plus an
 * incrementing number. The number counts up from the highest "<title> N"
 * name already present, so boards stay distinguishable from the tab's name
 * without the user typing anything.
 */
export function nextBoardName(title: string, boards: BoardState[]): string {
  let max = 0
  for (const b of boards) {
    if (!b.name.startsWith(title)) continue
    const m = /^\s+(\d+)$/.exec(b.name.slice(title.length))
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${title} ${max + 1}`
}

/**
 * Story 12.6: a fresh default board stacked one pad above the topmost
 * existing board (smallest originY) and aligned to the same grid — same
 * originX, one empty pad row between the two boards' pad fields. The first
 * board of a design stacks at the default position instead. The caller
 * records history and assigns the name.
 */
export function boardAbove(boards: BoardState[]): BoardState {
  const nb = createDefaultBoard()
  if (boards.length === 0) return nb
  let top = boards[0]
  for (const b of boards) if (b.originY < top.originY) top = b
  nb.originX = top.originX
  // Story 12.6: boards never overlap, borders included, so the new board
  // stacks one pad CLEAR of the highest body top among all boards — not one
  // pad above the topmost pad field as before. Floored to stay on the whole
  // pad grid; with the default 1.5 borders that is 39 pads above the topmost
  // origin (36 + 1.5 + 1.5), leaving one pad between the two drawn bodies.
  let highest = boards[0].originY - boards[0].border.top
  for (const b of boards) {
    const bodyTop = b.originY - b.border.top
    if (bodyTop < highest) highest = bodyTop
  }
  nb.originY = Math.floor(highest - nb.border.bottom - nb.height)
  return nb
}

/**
 * Story 12.6: the board under a physical point — the board whose pad field
 * covers it. Outside every board the first board answers, so clicks off the
 * board still place on the first board exactly as they did before
 * multi-board existed.
 */
export function boardAt(boards: BoardState[], x: number, y: number): BoardState {
  for (const b of boards) {
    if (
      x >= b.originX &&
      x < b.originX + b.width &&
      y >= b.originY &&
      y < b.originY + b.height
    ) {
      return b
    }
  }
  return boards[0]
}

/** Story 12.5: whether one side of the board carries pads. */
export function sideHasPads(
  board: BoardState,
  side: BoardSide,
): boolean {
  return side === 'top' ? board.padsTop : board.padsBottom
}

/**
 * Story 12.6: the first OTHER board whose drawn body intersects the body of
 * the given rectangle, or null when the rectangle clears every board. The
 * no-overlap rule protects the whole drawn body — the pad field plus its
 * border margin — not just the pad field, so boards (and prospective frames)
 * compare as body rectangles: the given pad-field rect is grown by `self`'s
 * border and each other board's pad field by its own. Borders that merely
 * touch do not overlap; only intersecting bodies are refused.
 */
export function rectOverlapsBoards(
  boards: BoardState[],
  self: BoardState,
  x: number,
  y: number,
  width: number,
  height: number,
): BoardState | null {
  // The prospective body: the pad-field rect grown by self's border.
  const px = x - self.border.left
  const py = y - self.border.top
  const pw = width - 1 + self.border.left + self.border.right
  const ph = height - 1 + self.border.top + self.border.bottom
  for (const b of boards) {
    if (b === self) continue
    const bx = b.originX - b.border.left
    const by = b.originY - b.border.top
    const bw = b.width - 1 + b.border.left + b.border.right
    const bh = b.height - 1 + b.border.top + b.border.bottom
    if (px < bx + bw && bx < px + pw && py < by + bh && by < py + ph) {
      return b
    }
  }
  return null
}

/**
 * Story 12.6: the board whose BORDER margin — its drawn body outside the
 * pad field — contains the point, or null when the point sits on any
 * board's pad field or outside every body. The bottom pane mirrors each
 * board in place, so with mirror=true the body rect is tested mirrored
 * around the board's own centre: the physical RIGHT border lands on the
 * left there. Board drag starts on these presses (Story 12.6); presses on
 * a pad field belong to the pane's usual jobs.
 */
export function boardBorderAt(
  boards: BoardState[],
  x: number,
  y: number,
  mirror: boolean,
): BoardState | null {
  // The pad field wins: a point over any board's pads belongs to that
  // board's pane jobs, never to a border drag. (Bodies no longer overlap -
  // Story 12.6 - so a neighbour's border can never reach over these pads
  // anyway; the guard keeps a point on its own board's field unambiguous.)
  for (const b of boards) {
    if (
      x >= b.originX &&
      x < b.originX + b.width &&
      y >= b.originY &&
      y < b.originY + b.height
    ) {
      return null
    }
  }
  for (const b of boards) {
    const left = mirror ? b.originX - b.border.right : b.originX - b.border.left
    const right = mirror
      ? b.originX + b.width - 1 + b.border.left
      : b.originX + b.width - 1 + b.border.right
    if (
      x >= left &&
      x <= right &&
      y >= b.originY - b.border.top &&
      y <= b.originY + b.height - 1 + b.border.bottom
    ) {
      return b
    }
  }
  return null
}

/** Rotate a point about the component origin by quarter-turns. */
export function rotatePoint(
  x: number,
  y: number,
  rotation: Rotation | number,
): { x: number; y: number } {
  const r = (((rotation % 4) + 4) % 4) as 0 | 1 | 2 | 3
  if (r === 0) return { x, y }
  if (r === 1) return { x: -y, y: x }
  if (r === 2) return { x: -x, y: -y }
  return { x: y, y: -x }
}

/**
 * Offset from the component origin to its lowest-numbered pin, after
 * rotation. Placement puts this pin on the pad under the cursor
 * (Story 5.3 tweak), so the ghost/placed origin is cursor minus this.
 */
export function lowestPinOffset(
  comp: LibraryComponent,
  rotation: Rotation,
): { x: number; y: number } {
  if (comp.pins.length === 0) return { x: 0, y: 0 }
  let best = comp.pins[0]
  for (const p of comp.pins) if (p.number < best.number) best = p
  return rotatePoint(best.x, best.y, rotation)
}

export interface PlacedGeometry {
  pins: Array<{ name: string; number: number; x: number; y: number }>
  outline: Array<{ x: number; y: number }>
}

/** Library artwork rotated about the origin and translated to its pad. */
export function placedGeometry(
  comp: LibraryComponent,
  placed: Pick<PlacedComponent, 'x' | 'y' | 'rotation'>,
): PlacedGeometry {
  const pins = comp.pins.map((p) => {
    const r = rotatePoint(p.x, p.y, placed.rotation)
    return { name: p.name, number: p.number, x: r.x + placed.x, y: r.y + placed.y }
  })
  const outline = comp.outline.map((p) => {
    const r = rotatePoint(p.x, p.y, placed.rotation)
    return { x: r.x + placed.x, y: r.y + placed.y }
  })
  return { pins, outline }
}

/**
 * Story 8.7: whether a component's proposed new origin is refused — when any
 * of its pins would land on a pad occupied by another component's pin. A
 * component never blocks itself: the pads its own pins occupy at the moment
 * of the move count as free, so sliding a DIP along a row is a legal move.
 */
export function moveBlocked(
  proposedPins: Array<{ x: number; y: number }>,
  otherPinPads: Set<string>,
  ownPinPads: Set<string>,
): boolean {
  for (const p of proposedPins) {
    const key = `${p.x},${p.y}`
    if (otherPinPads.has(key) && !ownPinPads.has(key)) return true
  }
  return false
}

/**
 * Story 3.3: keep every pin on a pad, growing the board in any direction.
 * Only pin positions count — the body outline is allowed to hang over the
 * board edge. The part itself is never shifted (Story 5.3: no placement
 * jump); mutates `board` only.
 */
export function fitPlacement(
  board: BoardState,
  placed: PlacedComponent,
  comp: LibraryComponent,
): void {
  if (comp.pins.length === 0) return
  const geo = placedGeometry(comp, placed)
  const xs = geo.pins.map((p) => p.x)
  const ys = geo.pins.map((p) => p.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  // Grow left/up: extend the origin outward, keeping existing pads in place.
  if (minX < board.originX) {
    board.width += board.originX - minX
    board.originX = minX
  }
  if (minY < board.originY) {
    board.height += board.originY - minY
    board.originY = minY
  }
  // Grow right/down: extend width/height from the (possibly moved) origin.
  const maxRight = board.originX + board.width - 1
  const maxBottom = board.originY + board.height - 1
  if (maxX > maxRight) board.width = maxX + 1 - board.originX
  if (maxY > maxBottom) board.height = maxY + 1 - board.originY
}

/** Validate one placed component from a file/storage; null when malformed. */
export function normalizePlaced(raw: unknown): PlacedComponent | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as Record<string, unknown>
  if (typeof c.id !== 'string' || typeof c.guid !== 'string') return null
  if (typeof c.x !== 'number' || typeof c.y !== 'number') return null
  const side: BoardSide = c.side === 'bottom' ? 'bottom' : 'top'
  const rot = Number(c.rotation)
  const rotation = (rot === 1 || rot === 2 || rot === 3 ? rot : 0) as Rotation
  const ref = typeof c.ref === 'string' ? c.ref : ''
  const name = typeof c.name === 'string' ? c.name : ''
  return { id: c.id, guid: c.guid, side, x: c.x, y: c.y, rotation, ref, name }
}