/**
 * Component library data model (Story 4.1).
 *
 * Coordinates are in pad pitches (0.1") on the component's own grid,
 * origin at the component's reference pin. This schema is what the
 * component editor (Epic 10) will write and what library import/export
 * (Stories 4.3/4.4) carries.
 */

export interface Point {
  x: number
  y: number
}

/**
 * Story 10.7: where a pin's number/name label anchors, relative to the pin
 * centre — a 3×3 grid of positions, each half a pitch away (the centre one
 * sits on the pin itself). Named tl/tm/tr/ml/mm/mr/bl/bm/br.
 */
export type PinLabelAnchor =
  | 'tl' | 'tm' | 'tr'
  | 'ml' | 'mm' | 'mr'
  | 'bl' | 'bm' | 'br'

/** Story 10.7: which way the pin label text runs from its anchor point. */
export type PinLabelDirection = 'up' | 'down' | 'left' | 'right'

export const DEFAULT_PIN_LABEL_ANCHOR: PinLabelAnchor = 'br'
export const DEFAULT_PIN_LABEL_DIRECTION: PinLabelDirection = 'right'

/**
 * Story 12.4: the grid pitch a part is drawn on, in inches — the spacing
 * between adjacent pins on the part's own grid. Every part drawn so far is
 * a 0.1" part; the field is the plumbing for parts on other grids (Stories
 * 12.10/12.11). Stored as an optional number on library files; anything
 * missing or malformed is the 0.1" default.
 */
export const DEFAULT_COMPONENT_PITCH = 0.1

const PIN_LABEL_ANCHORS: readonly PinLabelAnchor[] = [
  'tl', 'tm', 'tr', 'ml', 'mm', 'mr', 'bl', 'bm', 'br',
]
const PIN_LABEL_DIRECTIONS: readonly PinLabelDirection[] = ['up', 'down', 'left', 'right']

/** The anchor's offset from the pin centre, in pad pitches. */
export function pinLabelAnchorOffset(anchor: PinLabelAnchor): Point {
  const col = anchor[1]
  const row = anchor[0]
  return {
    x: col === 'l' ? -0.5 : col === 'r' ? 0.5 : 0,
    y: row === 't' ? -0.5 : row === 'b' ? 0.5 : 0,
  }
}

/** Validate a stored/imported anchor; anything unrecognised is the default. */
export function pinLabelAnchorOr(raw: unknown): PinLabelAnchor {
  return typeof raw === 'string' &&
    (PIN_LABEL_ANCHORS as readonly string[]).includes(raw)
    ? (raw as PinLabelAnchor)
    : DEFAULT_PIN_LABEL_ANCHOR
}

/** Validate a stored/imported direction; anything unrecognised is the default. */
export function pinLabelDirectionOr(raw: unknown): PinLabelDirection {
  return typeof raw === 'string' &&
    (PIN_LABEL_DIRECTIONS as readonly string[]).includes(raw)
    ? (raw as PinLabelDirection)
    : DEFAULT_PIN_LABEL_DIRECTION
}

/**
 * Story 10.7: where and how a pin's label is drawn, resolved from the
 * component's anchor + direction settings. dx/dy are the label point's
 * offset from the pin centre in pad pitches (including the small baseline
 * nudge that centres the glyphs on the anchor row/column); rotation is the
 * SVG rotate() angle in degrees (0 for horizontal text); textAnchor picks
 * which end of the string sits on the label point. The board renderer and
 * the editor's preview both resolve labels through this, so what the
 * editor shows is what the board draws.
 */
export interface PinLabelPlacement {
  dx: number
  dy: number
  rotation: number
  textAnchor: 'start' | 'end'
}

/** Baseline nudge (pitches) that centres ~0.7px text on its anchor line. */
const LABEL_BASELINE = 0.25

export function pinLabelPlacement(
  anchor: PinLabelAnchor,
  direction: PinLabelDirection,
): PinLabelPlacement {
  const a = pinLabelAnchorOffset(anchor)
  switch (direction) {
    case 'left':
      // Horizontal, ending at the anchor: the text runs left from it.
      return { dx: a.x, dy: a.y + LABEL_BASELINE, rotation: 0, textAnchor: 'end' }
    case 'up':
      // Rotated a quarter-turn counter-clockwise: text runs up from the
      // anchor; the baseline nudge moves it along local +y (screen +x).
      return { dx: a.x + LABEL_BASELINE, dy: a.y, rotation: -90, textAnchor: 'start' }
    case 'down':
      // Rotated clockwise: text runs down from the anchor (screen -x nudge).
      return { dx: a.x - LABEL_BASELINE, dy: a.y, rotation: 90, textAnchor: 'start' }
    default:
      // Horizontal, starting at the anchor: the text runs right from it.
      return { dx: a.x, dy: a.y + LABEL_BASELINE, rotation: 0, textAnchor: 'start' }
  }
}

export interface Pin extends Point {
  name: string
  /**
   * Pin number: positive integer, unique within the component. Numbers need
   * not start at 1 or be contiguous (Story 4.1).
   */
  number: number
}

export interface LibraryComponent {
  guid: string
  /**
   * The part name — mandatory (a component without one is rejected on load
   * and import). Placed instances copy it into their own name field at
   * placement (Story 5.5) and it is drawn on the board's bottom edge.
   */
  name: string
  /** Manufacturer/ordering part number (e.g. "SN74HC00N"); empty = unset. */
  partNumber: string
  /** Where the part comes from (e.g. "Digi-Key", "Mouser"); empty = unset. */
  partSource: string
  description: string
  /** Path of categories, outermost first, e.g. ["ICs", "DIP-14"]. */
  category: string[]
  /** Tombstone marker (Story 4.5); deleted parts are hidden from menus. */
  deleted: boolean
  /** Body outline as a polygon in pad coordinates. */
  outline: Point[]
  pins: Pin[]
  /**
   * Story 5.4: explicit reference-designator prefix override (e.g. "U").
   * Empty/absent means the prefix is inferred from the name/category.
   */
  refPrefix: string
  /**
   * Story 10.7: where this part's pin number/name labels anchor relative
   * to each pin centre (3×3 grid, half-pitch steps); default bottom-right.
   */
  pinLabelAnchor: PinLabelAnchor
  /** Story 10.7: which way the pin label text runs from its anchor; default right. */
  pinLabelDirection: PinLabelDirection
  /**
   * Story 12.4: the part's grid pitch in inches (spacing between adjacent
   * pins on its own grid). All current parts are 0.1"; the plumbing for
   * other grids is Stories 12.10/12.11 — geometry still resolves in pad
   * pitches everywhere for now.
   */
  pitch: number
}

/** One library JSON file may contain several components. */
export interface LibraryFile {
  components: LibraryFileComponent[]
}

/** As parsed from JSON: deleted/outline optional, defaults applied. */
export interface LibraryFileComponent {
  guid: string
  name: string
  partNumber?: string
  partSource?: string
  description?: string
  category?: string[]
  deleted?: boolean
  outline?: Point[]
  pins?: Pin[]
  /** Story 5.4: reference-designator prefix override, e.g. "U". */
  refPrefix?: string
  /** Story 10.7: pin label anchor ("tl"…"br"); absent = default "br". */
  pinLabelAnchor?: string
  /** Story 10.7: pin label text direction; absent = default "right". */
  pinLabelDirection?: string
  /** Story 12.4: grid pitch in inches; absent = default 0.1. */
  pitch?: number
}

/**
 * Pin numbers must be positive integers, unique within the component
 * (Story 4.1). A component violating this is rejected so bad data never
 * reaches the board.
 */
function validPins(raw: LibraryFileComponent): boolean {
  const pins = Array.isArray(raw.pins) ? raw.pins : []
  const seen = new Set<number>()
  for (const p of pins) {
    if (!p || !Number.isInteger(p.number) || p.number < 1) {
      console.warn(`Component "${raw.name ?? '?'}" rejected: pin numbers must be positive integers.`)
      return false
    }
    if (seen.has(p.number)) {
      console.warn(`Component "${raw.name ?? '?'}" rejected: duplicate pin number ${p.number}.`)
      return false
    }
    seen.add(p.number)
  }
  return true
}

/**
 * Epic 8: the wiring tool adds a soldered pin wherever a wire end lands on a
 * pad that has no component pin yet, by placing an instance of a library part
 * named "Pin" — so those pins get reference designators (TP0, TP1, …) and pin
 * names (TP0-1) exactly like explicitly-placed pins. This is the set of
 * library guids that count as "a pin the wiring tool adds".
 */
export function isPinPart(comp: Pick<LibraryComponent, 'name' | 'deleted'>): boolean {
  return comp.name === 'Pin' && !comp.deleted
}

/**
 * The part name is mandatory (the editor marks it required and import
 * reports the rejections as their own section): a missing or blank name is
 * not a component. Returns the trimmed name, or null when there is none.
 */
export function partNameOf(raw: LibraryFileComponent | null | undefined): string | null {
  if (!raw || typeof raw.name !== 'string') return null
  const name = raw.name.trim()
  return name.length > 0 ? name : null
}

export function normalizeComponent(raw: LibraryFileComponent): LibraryComponent | null {
  if (!raw || typeof raw.guid !== 'string' || !raw.guid) return null
  const name = partNameOf(raw)
  if (name === null) return null
  if (!validPins(raw)) return null
  return {
    guid: raw.guid,
    name,
    partNumber: typeof raw.partNumber === 'string' ? raw.partNumber : '',
    partSource: typeof raw.partSource === 'string' ? raw.partSource : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    category: Array.isArray(raw.category) ? raw.category.filter((c) => typeof c === 'string') : [],
    deleted: raw.deleted === true,
    outline: Array.isArray(raw.outline) ? raw.outline : [],
    pins: Array.isArray(raw.pins) ? raw.pins : [],
    refPrefix:
      typeof raw.refPrefix === 'string' ? raw.refPrefix.trim().toUpperCase() : '',
    pinLabelAnchor: pinLabelAnchorOr(raw.pinLabelAnchor),
    pinLabelDirection: pinLabelDirectionOr(raw.pinLabelDirection),
    // Story 12.4: the part's grid pitch; missing or malformed is the 0.1" default.
    pitch:
      typeof raw.pitch === 'number' && Number.isFinite(raw.pitch) && raw.pitch > 0
        ? raw.pitch
        : DEFAULT_COMPONENT_PITCH,
  }
}