import { defineStore } from 'pinia'
import { boardAbove, createDefaultBoard, nextBoardName, type BoardState } from './board'
import { useHistoryStore } from './history'
import { parseLayoutFile, serializeDesigns, type LayoutFile } from '../model/layout'

const STORAGE_KEY = 'perfdraw:workspace'

/**
 * One open design (tab) in the MDI workspace — Story 1.1.
 * Each design owns its own boards so multiple designs stay independent.
 * Story 12.6: a design holds one or more boards; each board owns its
 * contents (components, wires), while the design keeps the shared things —
 * the title, the net-name map and the undo history.
 */
export interface Design {
  id: number
  title: string
  boards: BoardState[]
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
        boards: [createDefaultBoard()],
        netNames: {},
      }
      this.designs.push(design)
      this.activeId = id
      return design
    },

    /**
     * Story 12.6: add a board to the active design. The new board stacks one
     * pad above the topmost existing board, aligned to the same grid, and
     * gets the design title plus an incrementing number. One undo entry.
     */
    addBoard(): void {
      const design = this.activeDesign
      if (!design) return
      const b = boardAbove(design.boards)
      b.name = nextBoardName(design.title, design.boards)
      useHistoryStore().record(design)
      design.boards.push(b)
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

    /** Rename a design tab (the inline editor in TabBar). Callers keep an
     *  empty name out — a tab needs something to read. */
    renameDesign(id: number, title: string): void {
      const design = this.designs.find((d) => d.id === id)
      if (design) design.title = title
    },

    /** The whole workspace as a layout file object (Story 2.1). */
    layoutFile(): LayoutFile {
      return serializeDesigns(this.designs)
    },

    /**
     * Download the ACTIVE design as a JSON layout file (Story 2.1: one
     * design per file — the result is still a valid layout file, so Open
     * layout reads it back). No-ops with no design open; the menu disables
     * the item in that case.
     */
    saveToFile(): void {
      const design = this.activeDesign
      if (!design) return
      const json = JSON.stringify(serializeDesigns([design]), null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${design.title.replace(/[^\w-]+/g, '-') || 'design'}-layout.json`
      link.click()
      URL.revokeObjectURL(url)
    },

    /**
     * Add the designs from a layout file as new tabs — an import, not a
     * replace: open designs stay untouched (Story 2.1). Lands on the first
     * imported tab so the user sees what came in. Throws if the text is not
     * a valid PerfDraw layout file.
     */
    importDesigns(text: string): number {
      const file = parseLayoutFile(text)
      const addedIds: number[] = []
      for (const d of file.designs) {
        const id = this.nextId++
        this.designs.push({
          id,
          title: d.title,
          boards: d.boards,
          netNames: { ...d.netNames },
        })
        addedIds.push(id)
      }
      const first = addedIds[0]
      if (first !== undefined) this.activeId = first
      return addedIds.length
    },

    /**
     * Replace the workspace with the designs from a layout file — the
     * localStorage restore path (Story 2.3); the File menu's Import
     * layout uses importDesigns, which adds tabs instead.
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
        boards: d.boards,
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