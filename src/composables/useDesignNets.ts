import { computed } from 'vue'
import { placedGeometry } from '../stores/board'
import { computeNets, netKey, type Net, type NetPin } from '../model/nets'
import { useLibraryStore } from '../stores/library'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The active design's nets plus their display names (Stories 7.2/7.3).
 * Shared by the net list panel and the net list export so both always agree.
 */
export interface NetRow {
  net: Net
  /** Stable identity used to key the user's custom name. */
  key: string
  /** Custom name if given, otherwise the automatic "Net N". */
  name: string
}

export function useDesignNets() {
  const library = useLibraryStore()
  const workspace = useWorkspaceStore()

  /** Physical pins of every placed component (nets are physical, both sides). */
  const physicalPins = computed<NetPin[]>(() => {
    const design = workspace.activeDesign
    if (!design) return []
    const out: NetPin[] = []
    for (const placed of design.board.components) {
      const comp = library.components.find((c) => c.guid === placed.guid)
      if (!comp) continue
      for (const p of placedGeometry(comp, placed).pins) {
        out.push({ x: p.x, y: p.y, componentId: placed.id, pinNumber: p.number })
      }
    }
    return out
  })

  const nets = computed<Net[]>(() => {
    const design = workspace.activeDesign
    return design ? computeNets(design.wires, physicalPins.value) : []
  })

  /** Nets with display names, in board order. */
  const rows = computed<NetRow[]>(() => {
    const design = workspace.activeDesign
    const names = design?.netNames ?? {}
    return nets.value.map((net, i) => ({
      net,
      key: netKey(net),
      name: names[netKey(net)] || `Net ${i + 1}`,
    }))
  })

  /** Rename a net; an empty name drops back to the automatic one. */
  function setName(key: string, name: string): void {
    const design = workspace.activeDesign
    if (!design) return
    if (name) design.netNames[key] = name
    else delete design.netNames[key]
  }

  return { nets, rows, setName }
}