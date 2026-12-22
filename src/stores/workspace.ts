import { defineStore } from 'pinia'
import { createDefaultBoard, type BoardState } from './board'
import { useHistoryStore } from './history'
import type { Wire } from '../model/wire'
import { parseLayoutFile, serializeDesigns, type LayoutFile } from '../model/layout'

const STORAGE_KEY = 'perfdraw:workspace'

/**
 * One open design (tab) in the MDI workspace — Story 1.1.
 * Each design owns its own board state so multiple designs stay independent.
 */
export interface Design {
  id: number
  title: string
  board: BoardState
  wires: Wire[]
  /** User-given net names keyed by netKey (Stories 7.2/7.3). */
  netNames: Record<string, string>
}

/**
 * The MDI workspace: a set of open designs plus which one is active.
 * Tab mechanics (Epic 1) plus save/load/persistence (Epic 2). Board
 * rendering and editing arrive in later epics.
 */
export const useWorkspaceStore = defineStore('workspace', {
  state: () => ({
    designs: [] as Design[],
    activeId: null as number | null,
    nextId: 1,
  }),

  getters: {
    activeDesign(state): Design | null {
      return state.designs.find((d) => d.id === state.activeId) ?? null
    },
  },

  actions: {
    /** Open a new design tab and make it active. */
    addDesign(): Design {
      const id = this.nextId++
      const design: Design = {
        id,
        title: `Design ${id}`,
        board: createDefaultBoard(),
        wires: [],
        netNames: {},
      }
      this.designs.push(design)
      this.activeId = id
      return design
    },

    /** Close a design tab, activating a neighbour (or nothing if empty). */
    closeDesign(id: number): void {
      const index = this.designs.findIndex((d) => d.id === id)
      if (index === -1) return
      // Story 2.2: the closed design's session history goes with it.
      useHistoryStore().forget(id)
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

    /** The whole workspace as a layout file object (Story 2.1). */
    layoutFile(): LayoutFile {
      return serializeDesigns(this.designs)
    },

    /** Download the workspace as a JSON layout file. */
    saveToFile(): void {
      const json = JSON.stringify(this.layoutFile(), null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'perfdraw-layout.json'
      link.click()
      URL.revokeObjectURL(url)
    },

    /**
     * Replace the workspace with the designs from a layout file.
     * Throws if the text is not a valid PerfDraw layout file.
     */
    loadLayout(text: string): void {
      const file = parseLayoutFile(text)
      // Story 2.2: a loaded layout replaces every design, so the session's
      // undo history no longer describes what is on screen — forget it.
      useHistoryStore().clearAll()
      this.designs = file.designs.map((d, i) => ({
        id: i + 1,
        title: d.title,
        board: d.board,
        wires: d.wires,
        netNames: { ...d.netNames },
      }))
      this.nextId = this.designs.length + 1
      this.activeId = this.designs[0]?.id ?? null
    },

    /** Auto-persist (Story 2.3): write the workspace to localStorage. */
    persistToLocalStorage(): void {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.layoutFile()))
      } catch {
        // Storage full or unavailable — nothing to do for now.
      }
    },

    /** Auto-persist (Story 2.3): restore from localStorage if present. */
    restoreFromLocalStorage(): boolean {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return false
      try {
        this.loadLayout(raw)
        return true
      } catch {
        return false
      }
    },
  },
})