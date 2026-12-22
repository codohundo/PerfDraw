import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Design } from './workspace'

/**
 * Story 2.2: session-only undo/redo for design edits. Every edit records a
 * full JSON snapshot of the design's content (board, wires, net names) just
 * BEFORE the mutation; undo swaps in the previous snapshot and pushes the
 * current state onto the redo stack, and a new edit clears the redo buffer.
 * History is per design (keyed by id) and never persisted — closing the tab
 * or loading a layout file forgets it.
 *
 * The record()/undo()/redo() seam is deliberate: a future version-history
 * backend (git-like commit chain in IndexedDB, see DesignDoc "Future Ideas")
 * implements the same four functions with storage, and the call sites don't
 * change.
 */

/** Bounds memory: at most this many undo entries per design. */
const MAX_ENTRIES = 200

/** Everything an edit can change — id and title are never edited. */
type DesignContent = Pick<Design, 'board' | 'wires' | 'netNames'>

function snapshotOf(design: Design): string {
  return JSON.stringify({
    board: design.board,
    wires: design.wires,
    netNames: design.netNames,
  })
}

export const useHistoryStore = defineStore('history', () => {
  // Per-design stacks of snapshot JSON; redo stacks reset on every new edit.
  const undoStacks = ref<Record<number, string[]>>({})
  const redoStacks = ref<Record<number, string[]>>({})

  /** Record the current content as the pre-edit state; clears redo. */
  function record(design: Design): void {
    const stack = (undoStacks.value[design.id] ??= [])
    stack.push(snapshotOf(design))
    if (stack.length > MAX_ENTRIES) stack.shift()
    redoStacks.value[design.id] = []
  }

  /** Drop one entry without recording — a cancelled drag, no edit happened. */
  function discardLast(design: Design): void {
    undoStacks.value[design.id]?.pop()
  }

  function canUndo(designId: number | null): boolean {
    return designId !== null && (undoStacks.value[designId]?.length ?? 0) > 0
  }

  function canRedo(designId: number | null): boolean {
    return designId !== null && (redoStacks.value[designId]?.length ?? 0) > 0
  }

  /**
   * Step one edit back: the current content moves onto the redo stack and
   * the previous snapshot comes back. Returns false when there is nothing
   * to undo, leaving the design untouched.
   */
  function undo(design: Design): boolean {
    const stack = undoStacks.value[design.id]
    if (!stack?.length) return false
    const prev = stack.pop() as string
    ;(redoStacks.value[design.id] ??= []).push(snapshotOf(design))
    applySnapshot(design, prev)
    return true
  }

  /** Step one edit forward; the mirror of undo(). */
  function redo(design: Design): boolean {
    const stack = redoStacks.value[design.id]
    if (!stack?.length) return false
    const next = stack.pop() as string
    ;(undoStacks.value[design.id] ??= []).push(snapshotOf(design))
    applySnapshot(design, next)
    return true
  }

  /** Put a snapshot's content back into the live (reactive) design object. */
  function applySnapshot(design: Design, json: string): void {
    const s = JSON.parse(json) as DesignContent
    design.board = s.board
    design.wires = s.wires
    design.netNames = s.netNames
  }

  /**
   * Forget all history — a loaded layout replaces every design, so old
   * snapshots would no longer describe what is on screen.
   */
  function clearAll(): void {
    undoStacks.value = {}
    redoStacks.value = {}
  }

  /** Drop one design's history when its tab closes. */
  function forget(designId: number): void {
    delete undoStacks.value[designId]
    delete redoStacks.value[designId]
  }

  return { record, discardLast, canUndo, canRedo, undo, redo, clearAll, forget }
})