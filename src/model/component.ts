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
  }
}