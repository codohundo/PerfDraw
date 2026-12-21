import { createDefaultBoard, type BoardState } from '../stores/board'

/**
 * The on-disk / in-localStorage shape of a layout file (Story 2.1).
 *
 * `components` and `wires` are present but empty for now — they get filled in
 * by Epics 5 and 6. Keeping the keys in the format now means files saved
 * today stay readable by later versions.
 */

export const LAYOUT_FORMAT = 'perfdraw-layout'
export const LAYOUT_VERSION = 1

export interface SerializedDesign {
  title: string
  board: BoardState
  components: unknown[]
  wires: unknown[]
}

export interface LayoutFile {
  format: typeof LAYOUT_FORMAT
  version: number
  designs: SerializedDesign[]
}

export function serializeDesigns(
  designs: Array<{ title: string; board: BoardState }>,
): LayoutFile {
  return {
    format: LAYOUT_FORMAT,
    version: LAYOUT_VERSION,
    designs: designs.map((d) => ({
      title: d.title,
      board: { ...d.board },
      components: [],
      wires: [],
    })),
  }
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
    designs: data.designs.map((d) => ({
      title: typeof d?.title === 'string' && d.title ? d.title : 'Design',
      board:
        d?.board &&
        typeof d.board.height === 'number' &&
        typeof d.board.width === 'number'
          ? { height: d.board.height, width: d.board.width }
          : createDefaultBoard(),
      components: Array.isArray(d?.components) ? d.components : [],
      wires: Array.isArray(d?.wires) ? d.wires : [],
    })),
  }
}