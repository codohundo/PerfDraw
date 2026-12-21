/**
 * Board geometry defaults and types.
 *
 * These are plain constants/factories (not a Pinia store) because each open
 * design owns its own board state inside the workspace store. See Story 3.3
 * for the default size: 27 pads tall by 36 pads wide on a 0.1" pitch.
 */

export interface BoardState {
  height: number // pads tall
  width: number // pads wide
}

export const DEFAULT_BOARD_HEIGHT = 27
export const DEFAULT_BOARD_WIDTH = 36

export function createDefaultBoard(): BoardState {
  return { height: DEFAULT_BOARD_HEIGHT, width: DEFAULT_BOARD_WIDTH }
}