import { computed } from 'vue'
import { placedGeometry } from '../stores/board'
import {
  computeNets,
  netKey,
  netPointLabels,
  type Net,
  type NetPin,
} from '../model/nets'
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
  /** Custom name if given, otherwise the automatic one (Story 7.4). */
  name: string
  /**
   * Connection points for display/export: `<ref>-<pin>` for pads carrying a
   * component pin, `(x, y)` for plain pads (Story 7.3 tweak).
   */
  points: string[]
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

  /**
   * Automatic net name (Story 7.4): a net that contains component pins is
   * named after its first pin — `<ref>-<pinNumber>`, e.g. U0-1 — sorted by
   * reference designator first, pin number second. Wire-only nets fall back
   * to "Net N".
   */
  function autoName(net: Net, index: number, refOf: Map<string, string>): string {
    if (net.pins.length > 0) {
      const sorted = [...net.pins].sort((a, b) => {
        const ra = refOf.get(a.componentId) ?? ''
        const rb = refOf.get(b.componentId) ?? ''
        return ra.localeCompare(rb, undefined, { numeric: true }) || a.pinNumber - b.pinNumber
      })
      const first = sorted[0]
      const ref = refOf.get(first.componentId)
      if (ref) return `${ref}-${first.pinNumber}`
    }
    return `Net ${index + 1}`
  }

  /** Nets with display names and point labels, in board order. */
  const rows = computed<NetRow[]>(() => {
    const design = workspace.activeDesign
    const names = design?.netNames ?? {}
    const refOf = new Map((design?.board.components ?? []).map((c) => [c.id, c.ref]))
    // A pin's label: its instance ref plus pin number (U0-1). Pins on
    // instances saved before designators existed fall back to coordinates.
    const pinLabel = (p: NetPin): string | null => {
      const ref = refOf.get(p.componentId)
      return ref ? `${ref}-${p.pinNumber}` : null
    }
    return nets.value.map((net, i) => ({
      net,
      key: netKey(net),
      name: names[netKey(net)] || autoName(net, i, refOf),
      points: netPointLabels(net, pinLabel),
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