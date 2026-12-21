import { defineStore } from 'pinia'

/**
 * Board state. Defaults come from DesignDoc Story 3.3:
 * 27 pads tall by 36 pads wide, 0.1" pitch.
 */
export const useBoardStore = defineStore('board', {
  state: () => ({
    height: 27, // pads tall
    width: 36, // pads wide
  }),
})