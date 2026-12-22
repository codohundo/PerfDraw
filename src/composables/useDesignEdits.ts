import { computed } from 'vue'
import { isPinPart } from '../model/component'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import type { Wire } from '../model/wire'
import { useDesignNets } from './useDesignNets'

/**
 * Design editing (Epic 8, Story 8.5): the Delete key removes the pinned
 * selection — one wire, every wire of a pinned net, or a placed component.
 *
 * Deleting wires also cleans up the pins the wiring tool added for them: a
 * "Pin" instance at a deleted wire's soldered end is removed with the wire
 * unless a remaining wire still ends on that pad (a via tip over a pin-carrying
 * pad joins the pad's soldered cluster, so it counts as still using the pin).
 * Real component pins are never touched here — they belong to their component,
 * and Story 8.6 decides what happens to wires when a component is deleted.
 *
 * Undo is not wired up yet: the history stack is Story 2.2, still to come.
 */
export function useDesignEdits() {
  const workspace = useWorkspaceStore()
  const library = useLibraryStore()
  const ui = useUiStore()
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
   * Delete the pinned selection (Story 8.5). Returns whether anything was
   * removed. A component goes from both panes at once — the bottom view is a
   * mirror of the same instance — but its wires stay for now (Story 8.6).
   */
  function deletePinned(): boolean {
    const sel = ui.pinned
    const design = workspace.activeDesign
    if (!sel || !design) return false
    if (sel.kind === 'wire') {
      if (!design.wires.some((w) => w.id === sel.id)) return false
      deleteWires(new Set([sel.id]))
      ui.setPinned(null)
      return true
    }
    if (sel.kind === 'net') {
      const row = rows.value.find((r) => r.key === sel.id)
      if (!row) return false
      deleteWires(new Set(row.net.wireIds))
      delete design.netNames[sel.id]
      ui.setPinned(null)
      return true
    }
    // Component: remove the instance (wires stay — Story 8.6).
    const index = design.board.components.findIndex((c) => c.id === sel.id)
    if (index === -1) return false
    design.board.components.splice(index, 1)
    ui.setPinned(null)
    return true
  }

  return { deletePinned }
}
