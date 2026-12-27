import {
  createDefaultBoard,
  DEFAULT_BOARD_BORDER,
  DEFAULT_BOARD_PITCH,
  normalizePlaced,
  type BoardState,
  type PlacedComponent,
} from '../stores/board'
import { normalizeWire, type Wire } from './wire'

/**
 * The on-disk / in-localStorage shape of a layout file (Story 2.1).
 *
 * `components` holds placed component instances (Epic 5) and `wires` holds
 * wires (Epic 6). Keeping both keys in the format from the start means
 * files saved today stay readable by later versions.
 *
 * Story 12.6: designs gained a `boards` array — each board carries its own
 * fields plus its name and wires. Files without `boards` (everything saved
 * before multi-board) load as today's single board by wrapping the old
 * design-level `board` + `wires`; new files also mirror boards[0] under the
 * old keys so older versions of PerfDraw can still open them.
 */

export const LAYOUT_FORMAT = 'perfdraw-layout'
export const LAYOUT_VERSION = 1

export interface SerializedDesign {
  title: string
  /** Story 12.6: one entry per board, each with its fields, name and wires. */
  boards: BoardState[]
  /**
   * Legacy single-board mirror of boards[0], written by serializeDesigns so
   * older versions of PerfDraw (which know only board + wires) can open new
   * files as a single-board design. The parser ignores both when `boards`
   * is present.
   */
  board?: BoardState
  wires?: Wire[]
  /** User-given net names, keyed by netKey (Stories 7.2/7.3). */
  netNames: Record<string, string>
}

export interface LayoutFile {
  format: typeof LAYOUT_FORMAT
  version: number
  designs: SerializedDesign[]
}

/** One board's saved fields (Story 12.6: boards also carry name + wires). */
function serializeBoard(b: BoardState) {
  return {
    height: b.height,
    width: b.width,
    originX: b.originX,
    originY: b.originY,
    components: b.components.map((c) => ({ ...c })),
    // Story 12.3: the border is part of the board's saved state.
    border: { ...b.border },
    // Story 12.4: the board's hole spacing is part of its saved state.
    pitch: b.pitch,
    // Story 12.5: which sides carry pads.
    padsTop: b.padsTop,
    padsBottom: b.padsBottom,
    // Story 12.5 follow-up: whether the pad holes render at all.
    showHoles: b.showHoles,
    // Story 12.1: the size lock is part of the board's saved state.
    lockSize: b.lockSize === true,
    // Story 12.8: the board's template id ('' = the plain perfboard).
    template: b.template,
    // Story 12.6: the board's display name ('' = show the design title).
    name: b.name,
    // Story 12.6: the board's wires moved from the design into the board.
    wires: b.wires.map((w) => ({ ...w })),
  }
}

export function serializeDesigns(
  designs: Array<{
    title: string
    boards: BoardState[]
    netNames?: Record<string, string>
  }>,
): LayoutFile {
  return {
    format: LAYOUT_FORMAT,
    version: LAYOUT_VERSION,
    designs: designs.map((d) => ({
      title: d.title,
      boards: d.boards.map(serializeBoard),
      // The legacy mirror of boards[0] (see SerializedDesign).
      board: serializeBoard(d.boards[0]),
      wires: (d.boards[0]?.wires ?? []).map((w) => ({ ...w })),
      netNames: { ...(d.netNames ?? {}) },
    })),
  }
}

/** Net-name map from a file; malformed entries dropped, missing means none. */
function normalizeNetNames(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' && v) out[k] = v
    }
  }
  return out
}

/** Wires from a file; malformed entries are dropped, missing means none. */
function normalizeWires(raw: unknown): Wire[] {
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeWire).filter((w): w is Wire => w !== null)
}

/** Board with validated components; older files without them load empty. */
function normalizeBoard(raw: unknown): BoardState {
  if (raw && typeof raw === 'object') {
    const b = raw as Record<string, unknown>
    if (typeof b.height === 'number' && typeof b.width === 'number') {
      const components = Array.isArray(b.components)
        ? b.components
            .map(normalizePlaced)
            .filter((c): c is PlacedComponent => c !== null)
        : []
      // Files saved before boards could grow left/up have no origin; it
      // defaults to 0, matching the old fixed-at-zero coordinate frame.
      const originX = typeof b.originX === 'number' ? b.originX : 0
      const originY = typeof b.originY === 'number' ? b.originY : 0
      // Files saved before the size lock existed have no lockSize; it
      // defaults to off, matching the old always-expand behaviour.
      const lockSize = b.lockSize === true
      // Files saved before breadboards existed have no template; it defaults
      // to the plain perfboard. An id no bundled template answers to resolves
      // as the perfboard too (getBoardTemplate), so it is stored as-is.
      const template = typeof b.template === 'string' ? b.template : ''
      // Files saved before the border existed drew the classic 1.5-pad
      // margin; a bad stored value falls back to the same default. The
      // uniform-number form (an earlier iteration) loads as all sides equal.
      const side = (v: unknown): number =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : DEFAULT_BOARD_BORDER
      const border =
        b.border && typeof b.border === 'object'
          ? {
              top: side((b.border as Record<string, unknown>).top),
              right: side((b.border as Record<string, unknown>).right),
              bottom: side((b.border as Record<string, unknown>).bottom),
              left: side((b.border as Record<string, unknown>).left),
            }
          : typeof b.border === 'number' && Number.isFinite(b.border) && b.border >= 0
            ? {
                top: b.border,
                right: b.border,
                bottom: b.border,
                left: b.border,
              }
            : {
                top: DEFAULT_BOARD_BORDER,
                right: DEFAULT_BOARD_BORDER,
                bottom: DEFAULT_BOARD_BORDER,
                left: DEFAULT_BOARD_BORDER,
              }
      // Files saved before the pitch existed drew the classic 0.1" grid; a
      // bad stored value falls back to the same default.
      const pitch =
        typeof b.pitch === 'number' && Number.isFinite(b.pitch) && b.pitch > 0
          ? b.pitch
          : DEFAULT_BOARD_PITCH
      // Files saved before pad-side settings existed had both sides; only
      // an explicit false turns a side off. Same for the holes toggle: it
      // defaults on, only an explicit false hides the holes.
      const padsTop = b.padsTop !== false
      const padsBottom = b.padsBottom !== false
      const showHoles = b.showHoles !== false
      // Story 12.6: the board's display name ('' = show the design title)
      // and the board's wires. Files saved before multi-board have neither;
      // the single-board wrapper below supplies the wires.
      const name = typeof b.name === 'string' ? b.name : ''
      const wires = normalizeWires(b.wires)
      return {
        height: b.height,
        width: b.width,
        originX,
        originY,
        components,
        border,
        pitch,
        padsTop,
        padsBottom,
        showHoles,
        lockSize,
        template,
        name,
        wires,
      }
    }
  }
  return createDefaultBoard()
}

/** Parse and validate a layout file; throws on anything unrecognized. */
export function parseLayoutFile(text: string): LayoutFile {
  const data = JSON.parse(text) as Partial<LayoutFile> | null
  if (!data || typeof data !== 'object' || data.format !== LAYOUT_FORMAT) {
    throw new Error('Not a PerfDraw layout file.')
  }
  if (!Array.isArray(data.designs)) {
    throw new Error('Layout file contains no designs.')
  }
  return {
    format: LAYOUT_FORMAT,
    version: typeof data.version === 'number' ? data.version : 1,
    designs: data.designs.map((d) => {
      // Story 12.6: files with a boards array load as-is; older files (and
      // localStorage saved before multi-board) carry board + wires at the
      // design level, which wrap into a single-board design.
      let boards: BoardState[]
      if (Array.isArray(d?.boards) && d.boards.length > 0) {
        boards = d.boards.map(normalizeBoard)
      } else {
        const b = normalizeBoard(d?.board)
        b.wires = normalizeWires(d?.wires)
        boards = [b]
      }
      return {
        title: typeof d?.title === 'string' && d.title ? d.title : 'Design',
        boards,
        netNames: normalizeNetNames(d?.netNames),
      }
    }),
  }
}