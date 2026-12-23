import { computed } from 'vue'
import { isPinPart } from '../model/component'
import { placedGeometry } from '../stores/board'
import { useLibraryStore } from '../stores/library'
import { useHistoryStore } from '../stores/history'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore, type Design } from '../stores/workspace'
import type { Wire } from '../model/wire'
import { useDesignNets } from './useDesignNets'

/** Which side of the board a single-side trim removes pads from (Story 9.6). */
export type TrimSide = 'left' | 'right' | 'top' | 'bottom'

/**
 * Design editing (Epic 8, Story 8.5): the Delete key removes the pinned
 * selection — one wire, every wire of a pinned net, or a placed component.
 *
 * Deleting wires also cleans up the pins the wiring tool added for them: a
 * "Pin" instance at a deleted wire's soldered end is removed with the wire
 * unless a remaining wire still ends on that pad (a via tip over a pin-carrying
 * pad joins the pad's soldered cluster, so it counts as still using the pin).
 * Real component pins are never touched — they belong to their component —
 * but Story 8.6 removes the wires soldered to a deleted component's pins.
 *
 * Story 2.2: every delete records one pre-edit snapshot, so a single
 * Ctrl+Z brings the selection (and everything it took with it) back.
 */
export function useDesignEdits() {
  const workspace = useWorkspaceStore()
  const library = useLibraryStore()
  const ui = useUiStore()
  const history = useHistoryStore()
  const { rows } = useDesignNets()

  /** Instance ids whose library part is a wiring-tool "Pin" part. */
  const wirePinIds = computed(() => {
    const design = workspace.activeDesign
    if (!design) return new Set<string>()
    const libById = new Map(library.components.map((c) => [c.guid, c]))
    return new Set(
      design.board.components
        .filter((c) => {
          const comp = libById.get(c.guid)
          return comp ? isPinPart(comp) : false
        })
        .map((c) => c.id),
    )
  })

  /** Pads carrying an endpoint (soldered joint or via tip) of any wire. */
  function endpointPads(list: Wire[]): Set<string> {
    const pads = new Set<string>()
    for (const w of list) {
      pads.add(`${w.x1},${w.y1}`)
      pads.add(`${w.x2},${w.y2}`)
    }
    return pads
  }

  /** Remove the given wires, then clean up the wiring pins they named. */
  function deleteWires(wireIds: Set<string>): void {
    const design = workspace.activeDesign
    if (!design) return
    if (!design.wires.some((w) => wireIds.has(w.id))) return
    design.wires = design.wires.filter((w) => !wireIds.has(w.id))
    const pins = wirePinIds.value
    if (pins.size === 0) return
    const kept = endpointPads(design.wires)
    const libById = new Map(library.components.map((c) => [c.guid, c]))
    design.board.components = design.board.components.filter((placed) => {
      if (!pins.has(placed.id)) return true
      const comp = libById.get(placed.guid)
      if (!comp || !isPinPart(comp)) return true
      // The pin's pad still carries a wire end? Keep it; otherwise it was
      // named for a deleted wire and goes with it.
      return kept.has(`${placed.x},${placed.y}`)
    })
  }

  /**
   * Delete the pinned selection (Story 8.5, wires in Story 8.6). Returns
   * whether anything was removed. A component goes from both panes at once —
   * the bottom view is a mirror of the same instance — taking the wires
   * soldered to its pins with it. Story 8.4: the selection may hold several
   * items; they all go, as one undo entry.
   */
  function deletePinned(): boolean {
    const design = workspace.activeDesign
    if (!design || ui.pinned.length === 0) return false
    // Only entries that still exist count; a stale pin deletes nothing.
    const live = ui.pinned.filter((sel) => {
      if (sel.kind === 'wire') return design.wires.some((w) => w.id === sel.id)
      if (sel.kind === 'net') return rows.value.some((r) => r.key === sel.id)
      return design.board.components.some((c) => c.id === sel.id)
    })
    if (live.length === 0) return false
    // One snapshot for the whole batch: a single Ctrl+Z brings it all back.
    history.record(design)
    for (const sel of live) {
      if (sel.kind === 'wire') {
        deleteWires(new Set([sel.id]))
        continue
      }
      if (sel.kind === 'net') {
        const row = rows.value.find((r) => r.key === sel.id)
        if (!row) continue
        deleteWires(new Set(row.net.wireIds))
        delete design.netNames[sel.id]
        continue
      }
      // Component (Story 8.6): the instance leaves both panes at once, and so
      // do the wires soldered to its pins — a wire counts as connected when a
      // JOINT endpoint sits on a pad the component carries a pin on (rotation
      // included, via placedGeometry). Via tips pass through unsoldered, and a
      // pin that only sat mid-span under a wire does not delete it either:
      // that soldering simply ends when the pin leaves. Nets are never deleted
      // outright here — remaining wires keep their net, and a net that loses
      // every wire vanishes on its own, custom name included.
      const index = design.board.components.findIndex((c) => c.id === sel.id)
      if (index === -1) continue
      const placed = design.board.components[index]
      const doomed = new Set<string>()
      const libComp = library.components.find((c) => c.guid === placed.guid)
      if (libComp) {
        const pinPads = new Set(
          placedGeometry(libComp, placed).pins.map((p) => `${p.x},${p.y}`),
        )
        for (const w of design.wires) {
          const startSoldered = !w.via1 && pinPads.has(`${w.x1},${w.y1}`)
          const endSoldered = !w.via2 && pinPads.has(`${w.x2},${w.y2}`)
          if (startSoldered || endSoldered) doomed.add(w.id)
        }
      }
      design.board.components.splice(index, 1)
      deleteWires(doomed)
    }
    // Custom names of nets that lost every wire go with them.
    const surviving = new Set(rows.value.map((r) => r.key))
    for (const key of Object.keys(design.netNames)) {
      if (!surviving.has(key)) delete design.netNames[key]
    }
    ui.setPinned(null)
    return true
  }

  // --- Board trimming (Story 9.6) ---

  /**
   * Every pad point the design uses: all placed pins (component pins and the
   * connection pins the wiring tool adds, via placedGeometry) and every wire
   * endpoint. Manhattan corners between endpoints lie on the endpoint box,
   * so the endpoints alone are the design's bounding box.
   */
  function usedPoints(design: Design): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = []
    const libById = new Map(library.components.map((c) => [c.guid, c]))
    for (const placed of design.board.components) {
      const libComp = libById.get(placed.guid)
      if (!libComp) continue
      for (const p of placedGeometry(libComp, placed).pins) {
        pts.push({ x: p.x, y: p.y })
      }
    }
    for (const w of design.wires) {
      pts.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })
    }
    return pts
  }

  /** The design's bounding box of used pads, or null when nothing is placed. */
  function usedBounds(design: Design): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const pts = usedPoints(design)
    if (pts.length === 0) return null
    let minX = pts[0].x
    let minY = pts[0].y
    let maxX = pts[0].x
    let maxY = pts[0].y
    for (const p of pts) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
    return { minX, minY, maxX, maxY }
  }

  /**
   * "Shrink to fit": shrink the board until the design's bounding box sits
   * flush with the board edges — leftmost in the first column, topmost in
   * the first row, rightmost in the last column, bottommost in the last row.
   * Everything placed keeps its absolute pad coordinates; only the board's
   * frame moves, so the design keeps its shape. Returns whether anything
   * changed (already tight, or nothing placed → nothing to do).
   */
  function trimToFit(): boolean {
    const design = workspace.activeDesign
    if (!design) return false
    const box = usedBounds(design)
    if (!box) return false
    const b = design.board
    const w = box.maxX - box.minX + 1
    const h = box.maxY - box.minY + 1
    if (b.originX === box.minX && b.originY === box.minY && b.width === w && b.height === h) {
      return false
    }
    history.record(design)
    b.originX = box.minX
    b.originY = box.minY
    b.width = w
    b.height = h
    return true
  }

  /**
   * Single-side trim: remove exactly one unused pad row/column from that
   * side, leaving the other three edges where they are. Refuses (returns
   * false) when the edge is in use or the board is one pad on that axis.
   */
  function trimSide(side: TrimSide): boolean {
    const design = workspace.activeDesign
    if (!design) return false
    const b = design.board
    if ((side === 'left' || side === 'right') && b.width <= 1) return false
    if ((side === 'top' || side === 'bottom') && b.height <= 1) return false
    const box = usedBounds(design)
    if (box) {
      const inUse =
        side === 'left'
          ? box.minX === b.originX
          : side === 'right'
            ? box.maxX === b.originX + b.width - 1
            : side === 'top'
              ? box.minY === b.originY
              : box.maxY === b.originY + b.height - 1
      if (inUse) return false
    }
    history.record(design)
    if (side === 'left') {
      b.originX += 1
      b.width -= 1
    } else if (side === 'right') {
      b.width -= 1
    } else if (side === 'top') {
      b.originY += 1
      b.height -= 1
    } else {
      b.height -= 1
    }
    return true
  }

  /**
   * Resize counterpart of trimSide: add exactly one pad row/column to that
   * side (the board's frame grows outward; every placed item keeps its
   * absolute pad coordinates). The upper size bound is the toolbar's concern
   * (it disables the button); this always succeeds when a design is open.
   */
  function growSide(side: TrimSide): boolean {
    const design = workspace.activeDesign
    if (!design) return false
    const b = design.board
    history.record(design)
    if (side === 'left') {
      b.originX -= 1
      b.width += 1
    } else if (side === 'right') {
      b.width += 1
    } else if (side === 'top') {
      b.originY -= 1
      b.height += 1
    } else {
      b.height += 1
    }
    return true
  }

  return { deletePinned, trimToFit, trimSide, growSide, usedBounds }
}
