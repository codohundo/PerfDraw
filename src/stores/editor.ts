import { defineStore } from 'pinia'
import { reactive } from 'vue'
import type { LibraryComponent, Pin, Point } from '../model/component'
import {
  DEFAULT_COMPONENT_PITCH,
  DEFAULT_PIN_LABEL_ANCHOR,
  DEFAULT_PIN_LABEL_DIRECTION,
} from '../model/component'
import { useLibraryStore } from './library'
import { uid } from '../utils/uid'

/**
 * Epic 10 — the component editor (Stories 10.1–10.6).
 *
 * The editor works on a DRAFT copy of a component: opening "new" starts from
 * a blank part, opening an existing part (Story 10.6) clones it. Saving
 * (Story 10.5) validates the draft under the Story 4.1 rules — pin numbers
 * must be positive integers, unique within the part — then writes it into
 * the in-memory library immediately (new parts get a random GUID; edits keep
 * the original), so the part is usable in layouts at once. Exporting the
 * library (Story 4.3) is how the change is persisted on demand.
 *
 * Coordinates are pad pitches (0.1") on the part's own grid, origin at the
 * reference pin — the same frame the board uses when it places the part.
 */

/** The two drawing tools of the editor canvas (Stories 10.2/10.3). */
export type EditorTool = 'pin' | 'outline'

/** A fresh random GUID for newly created parts (Story 10.5). */
function newGuid(): string {
  return uid()
}

/** The smallest legal outline: three distinct points make a body. */
const MIN_OUTLINE_POINTS = 3

/**
 * A plain deep copy of a component. structuredClone cannot clone Pinia's
 * reactive proxies (DataCloneError), and the draft must not stay a live
 * reference into the library — so the copy goes through JSON, which is also
 * exactly the shape the library stores.
 */
function plainClone(comp: LibraryComponent): LibraryComponent {
  return JSON.parse(JSON.stringify(comp)) as LibraryComponent
}

export interface EditorState {
  /** null = no editor window open. */
  open: boolean
  /** GUID of the part being edited, or null for a brand-new part. */
  guid: string | null
  /** The draft being edited — never a reference into the library. */
  draft: LibraryComponent
  tool: EditorTool
  /** Index into draft.pins of the selected pin (pin tool), -1 = none. */
  selectedPin: number
  /** Index into draft.outline of the selected vertex (outline tool), -1 = none. */
  selectedPoint: number
  /** Validation messages shown next to the Save button; empty = savable. */
  errors: string[]
}

export const useEditorStore = defineStore('editor', {
  state: (): EditorState => ({
    open: false,
    guid: null,
    draft: emptyDraft(),
    tool: 'pin',
    selectedPin: -1,
    selectedPoint: -1,
    errors: [],
  }),

  getters: {
    /** True when editing an existing part (Story 10.6) vs. a new one. */
    isExisting(state): boolean {
      return state.guid !== null
    },
    /** The next unused positive pin number (Story 10.2's default). */
    nextPinNumber(state): number {
      let n = 1
      const used = new Set(state.draft.pins.map((p) => p.number))
      while (used.has(n)) n++
      return n
    },
  },

  actions: {
    /** Story 10.1: open the editor on a brand-new part. */
    openNew(): void {
      this.guid = null
      this.draft = emptyDraft()
      this.tool = 'pin'
      this.selectedPin = -1
      this.selectedPoint = -1
      this.errors = []
      this.open = true
    },

    /**
     * Story 10.6: open an existing library part for editing. The draft is a
     * deep clone, so cancelling leaves the library untouched; saving keeps
     * the part's GUID.
     */
    openExisting(guid: string): void {
      const library = useLibraryStore()
      const comp = library.components.find((c) => c.guid === guid)
      if (!comp) return
      this.guid = comp.guid
      this.draft = plainClone(comp)
      this.tool = 'pin'
      this.selectedPin = -1
      this.selectedPoint = -1
      this.errors = []
      this.open = true
    },

    close(): void {
      this.open = false
    },

    setTool(tool: EditorTool): void {
      this.tool = tool
      // Selection belongs to the tool that made it.
      this.selectedPin = -1
      this.selectedPoint = -1
    },

    selectPin(index: number): void {
      this.selectedPin = index
      this.selectedPoint = -1
    },

    selectPoint(index: number): void {
      this.selectedPoint = index
      this.selectedPin = -1
    },

    clearSelection(): void {
      this.selectedPin = -1
      this.selectedPoint = -1
    },

    // --- Pins (Story 10.2) ---

    /** Place a pin at a grid point (snapped by the canvas). */
    addPin(x: number, y: number): void {
      this.draft.pins.push({ x, y, name: '', number: this.nextPinNumber })
      this.selectedPin = this.draft.pins.length - 1
      this.selectedPoint = -1
    },

    /** Rename the selected pin; empty is allowed (the board shows the number). */
    setPinName(index: number, name: string): void {
      const pin = this.draft.pins[index]
      if (pin) pin.name = name
    },

    /** Move the selected pin to a grid point. */
    movePin(index: number, x: number, y: number): void {
      const pin = this.draft.pins[index]
      if (!pin) return
      pin.x = x
      pin.y = y
    },

    removePin(index: number): void {
      this.draft.pins.splice(index, 1)
      if (this.selectedPin >= this.draft.pins.length) this.selectedPin = -1
    },

    // --- Outline (Story 10.3) ---

    /** Append an outline vertex at a grid point. */
    addPoint(x: number, y: number): void {
      this.draft.outline.push({ x, y })
      this.selectedPoint = this.draft.outline.length - 1
      this.selectedPin = -1
    },

    /** Move the selected outline vertex to a grid point. */
    movePoint(index: number, x: number, y: number): void {
      const p = this.draft.outline[index]
      if (!p) return
      p.x = x
      p.y = y
    },

    removePoint(index: number): void {
      this.draft.outline.splice(index, 1)
      if (this.selectedPoint >= this.draft.outline.length) this.selectedPoint = -1
    },

    // --- Properties (Story 10.4) ---

    /** Category path from the " / "-joined input, segments trimmed. */
    setCategoryPath(text: string): void {
      this.draft.category = text
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    },

    /** The category path as the properties input shows it. */
    categoryPath(): string {
      return this.draft.category.join(' / ')
    },

    // --- Validation + save (Story 10.5) ---

    /**
     * The Story 4.1 rules, checked live so Save can refuse bad data: pin
     * numbers positive integers and unique, at least one pin, a name, and an
     * outline of either nothing or at least three points.
     */
    validate(): string[] {
      const errors: string[] = []
      const d = this.draft
      if (!d.name.trim()) errors.push('The part needs a part name.')
      const seen = new Set<number>()
      for (const p of d.pins) {
        if (!Number.isInteger(p.number) || p.number < 1) {
          errors.push('Pin numbers must be positive integers.')
          break
        }
        if (seen.has(p.number)) {
          errors.push(`Duplicate pin number ${p.number}.`)
          break
        }
        seen.add(p.number)
      }
      if (d.pins.length === 0) errors.push('The part needs at least one pin.')
      if (d.outline.length > 0 && d.outline.length < MIN_OUTLINE_POINTS) {
        errors.push('An outline needs at least three points (or none at all).')
      }
      return errors
    },

    /**
     * Story 10.5: write the draft into the in-memory library — new parts get
     * a random GUID, edits keep the part's GUID (Story 10.6) — so the change
     * is instantly usable in layouts and the top menus. Returns false (with
     * errors filled in) when the draft is invalid; the library is untouched.
     */
    save(): boolean {
      const errors = this.validate()
      this.errors = errors
      if (errors.length > 0) return false
      const library = useLibraryStore()
      const comp: LibraryComponent = {
        ...plainClone(this.draft),
        guid: this.guid ?? newGuid(),
        // Saving is an explicit act — a tombstoned part comes back active.
        deleted: false,
      }
      library.upsertComponent(comp)
      this.guid = comp.guid
      this.open = false
      return true
    },
  },
})

function emptyDraft(): LibraryComponent {
  return {
    guid: '',
    name: '',
    partNumber: '',
    partSource: '',
    description: '',
    category: [],
    deleted: false,
    outline: [],
    pins: [] as Pin[],
    refPrefix: '',
    pinLabelAnchor: DEFAULT_PIN_LABEL_ANCHOR,
    pinLabelDirection: DEFAULT_PIN_LABEL_DIRECTION,
    pitch: DEFAULT_COMPONENT_PITCH,
  }
}

/** Re-exported for the canvas's convenience. */
export type { Point }