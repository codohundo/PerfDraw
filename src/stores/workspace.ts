import { defineStore } from 'pinia'
import { createDefaultBoard, type BoardState } from './board'

/**
 * One open design (tab) in the MDI workspace — Story 1.1.
 * Each design owns its own board state so multiple designs stay independent.
 */
export interface Design {
  id: number
  title: string
  board: BoardState
}

let nextId = 1

/**
 * The MDI workspace: a set of open designs plus which one is active.
 * Only the tab/workspace mechanics live here for now (Epic 1); the board
 * rendering and editing arrive in later epics.
 */
export const useWorkspaceStore = defineStore('workspace', {
  state: () => ({
    designs: [] as Design[],
    activeId: null as number | null,
  }),

  getters: {
    activeDesign(state): Design | null {
      return state.designs.find((d) => d.id === state.activeId) ?? null
    },
  },

  actions: {
    /** Open a new design tab and make it active. */
    addDesign(): Design {
      const id = nextId++
      const design: Design = {
        id,
        title: `Design ${id}`,
        board: createDefaultBoard(),
      }
      this.designs.push(design)
      this.activeId = id
      return design
    },

    /** Close a design tab, activating a neighbour (or nothing if empty). */
    closeDesign(id: number): void {
      const index = this.designs.findIndex((d) => d.id === id)
      if (index === -1) return
      this.designs.splice(index, 1)

      if (this.activeId !== id) return
      if (this.designs.length === 0) {
        this.activeId = null
        return
      }
      // Prefer the tab that slides into the closed tab's position.
      const newIndex = Math.min(index, this.designs.length - 1)
      this.activeId = this.designs[newIndex].id
    },

    /** Make an existing design tab active. */
    setActive(id: number): void {
      if (this.designs.some((d) => d.id === id)) {
        this.activeId = id
      }
    },
  },
})