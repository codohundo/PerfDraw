import { computed } from 'vue'
import { placedGeometry } from '../stores/board'
import {
  computeNets,
  netKey,
  netPointLabels,
  netSegments,
  type Net,
  type NetPin,
  type NetSegment,
} from '../model/nets'
import { isPinPart } from '../model/component'
import { resolveBoard } from '../model/boardTemplates'
import { useHistoryStore } from '../stores/history'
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
  /**
   * The net's copper as pairs of soldered points for the net list: a pin
   * label where a pad has a pin, null for a bare joint (rendered as a red
   * X). Via corners where the wire keeps going are not shown.
   */
  segments: NetSegment[]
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
    if (!design) return []
    // Story 12.8: a breadboard's internal connections — the tie-point strips
    // and bus groups that are always one node — feed the net computation, so
    // a wire or a placed pin landing anywhere in a strip or a bus joins that
    // net automatically. A perfboard resolves to no groups, so its nets are
    // unchanged. One computation, shared by the list and the export.
    const { groups } = resolveBoard(design.board)
    return computeNets(design.wires, physicalPins.value, groups)
  })

  /**
   * Automatic net name (Story 7.4): a net that contains component pins is
   * named after its first pin — `<ref>-<pinNumber>`, e.g. U0-1 — sorted by
   * reference designator first, pin number second. Wire-only nets fall back
   * to "Net N".
   *
   * Epic 8: pins the wiring tool adds (library parts named "Pin", e.g. TP0)
   * are de-prioritised — a net containing a real component pin is named after
   * that component, not a wiring pin. Only when a net has no real-component
   * pin does a wiring pin name it.
   */
  function autoName(
    net: Net,
    index: number,
    refOf: Map<string, string>,
    wirePinIds: Set<string>,
  ): string {
    const byRef = (a: NetPin, b: NetPin): number => {
      const ra = refOf.get(a.componentId) ?? ''
      const rb = refOf.get(b.componentId) ?? ''
      return ra.localeCompare(rb, undefined, { numeric: true }) || a.pinNumber - b.pinNumber
    }
    const real = net.pins.filter((p) => !wirePinIds.has(p.componentId))
    const pool = real.length > 0 ? real : net.pins
    if (pool.length > 0) {
      const first = [...pool].sort(byRef)[0]
      const ref = refOf.get(first.componentId)
      if (ref) return `${ref}-${first.pinNumber}`
    }
    return `Net ${index + 1}`
  }

  /** Nets with display names and point labels, in board order. */
  const rows = computed<NetRow[]>(() => {
    const design = workspace.activeDesign
    const names = design?.netNames ?? {}
    const components = design?.board.components ?? []
    const refOf = new Map(components.map((c) => [c.id, c.ref]))
    // Instance ids whose library part is a "Pin" part — pins the wiring tool
    // adds. Used to keep net names anchored to real components (Epic 8).
    const libById = new Map(library.components.map((c) => [c.guid, c]))
    const wirePinIds = new Set(
      components.filter((c) => {
        const comp = libById.get(c.guid)
        return comp ? isPinPart(comp) : false
      }).map((c) => c.id),
    )
    // A pin's label: its instance ref plus pin number (U0-1). Pins on
    // instances saved before designators existed fall back to coordinates.
    const pinLabel = (p: NetPin): string | null => {
      const ref = refOf.get(p.componentId)
      return ref ? `${ref}-${p.pinNumber}` : null
    }
    const wires = design?.wires ?? []
    return nets.value.map((net, i) => {
      // Pad -> pin label for segment ends; a pad with no pin gets null (a
      // red X). Several pins on one pad: the first in net order wins.
      const labelsByPad = new Map<string, string>()
      for (const p of net.pins) {
        const label = pinLabel(p)
        const key = `${p.x},${p.y}`
        if (label !== null && !labelsByPad.has(key)) labelsByPad.set(key, label)
      }
      return {
        net,
        key: netKey(net),
        name: names[netKey(net)] || autoName(net, i, refOf, wirePinIds),
        points: netPointLabels(net, pinLabel),
        segments: netSegments(net, wires, (x, y) => labelsByPad.get(`${x},${y}`) ?? null),
      }
    })
  })

  /** Rename a net; an empty name drops back to the automatic one. */
  function setName(key: string, name: string): void {
    const design = workspace.activeDesign
    if (!design) return
    // Story 2.2: a rename that changes nothing records nothing; a real one
    // is a single undo entry.
    const before = design.netNames[key]
    const after = name || undefined
    if (before === after) return
    useHistoryStore().record(design)
    if (name) design.netNames[key] = name
    else delete design.netNames[key]
  }

  return { nets, rows, setName }
}