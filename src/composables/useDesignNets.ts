import { computed } from 'vue'
import { placedGeometry, type BoardState } from '../stores/board'
import {
  computeNets,
  netKey,
  netPointLabels,
  netSegments,
  type Net,
  type NetListSection,
  type NetPin,
  type NetSegment,
} from '../model/nets'
import type { Wire } from '../model/wire'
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
  /**
   * Story 12.6: the index of the board the net belongs to — the net list
   * groups its rows into per-board blocks with this. The cross-board list's
   * rows carry -1: they belong to the design, not to one board.
   */
  boardIndex: number
}

export function useDesignNets() {
  const library = useLibraryStore()
  const workspace = useWorkspaceStore()

  /** Physical pins of every placed component (nets are physical, both sides). */
  function pinsOf(board: BoardState): NetPin[] {
    const out: NetPin[] = []
    for (const placed of board.components) {
      const comp = library.components.find((c) => c.guid === placed.guid)
      if (!comp) continue
      for (const p of placedGeometry(comp, placed).pins) {
        out.push({ x: p.x, y: p.y, componentId: placed.id, pinNumber: p.number })
      }
    }
    return out
  }

  /**
   * Story 12.6: each board computes its own nets — its own wires minus the
   * cross-board wires, template copper (Story 12.8's breadboard strips and
   * buses included) and its own pins. A cross-board wire — one whose
   * endpoint lands in another board's pad field — is lifted out of its home
   * board into the design's single cross-board list (computed below, with
   * the pins of every board it touches, so a pin on the far pad labels the
   * link like any other pin). The board's own copper stays whole on it. One
   * computation, shared by the list and the export.
   */
  const boardNets = computed(() => {
    const design = workspace.activeDesign
    if (!design) return []
    const boards = design.boards
    return boards.map((b) => {
      const { groups } = resolveBoard(b)
      const crossWireIds = new Set<string>()
      const touched: BoardState[] = []
      for (const w of b.wires) {
        const ends: Array<[number, number]> = [
          [w.x1, w.y1],
          [w.x2, w.y2],
        ]
        for (const other of boards) {
          if (other === b) continue
          let hit = false
          for (const [x, y] of ends) {
            if (
              x >= other.originX &&
              x < other.originX + other.width &&
              y >= other.originY &&
              y < other.originY + other.height
            ) {
              hit = true
              break
            }
          }
          if (hit) {
            crossWireIds.add(w.id)
            touched.push(other)
          }
        }
      }
      // The board's own nets compute from its own copper MINUS the
      // cross-board wires: the cross wires are lifted out, and the board's
      // copper — a ground plane, say — stays whole on the board with its
      // pins. The far board's copper never rides along.
      const localWires = b.wires.filter((w) => !crossWireIds.has(w.id))
      return {
        board: b,
        wires: b.wires,
        localNets: computeNets(localWires, pinsOf(b), groups),
        crossWireIds,
        touched,
      }
    })
  })

  /**
   * Story 12.6: the design's cross-board nets — ONE computation over every
   * cross-board wire in the design (they can chain through a shared pad on
   * an intermediate board), with the pins of every board they touch and NO
   * template groups: template copper is a board's own and stays on it. A
   * cross-board net holds just the off-board wire segments and the pins they
   * join — a ground link shows as the single wire between the two ground
   * pins, never as either board's whole ground plane. Nets of only
   * untouched pins (no wire) are dropped: the list is the wires' list.
   */
  const crossNets = computed<Net[]>(() => {
    const crossWires: Wire[] = []
    const pins: NetPin[] = []
    const seenBoards = new Set<BoardState>()
    for (const bn of boardNets.value) {
      if (bn.crossWireIds.size === 0) continue
      for (const id of bn.crossWireIds) {
        const w = bn.wires.find((x) => x.id === id)
        if (w) crossWires.push(w)
      }
      for (const other of [bn.board, ...bn.touched]) {
        if (seenBoards.has(other)) continue
        seenBoards.add(other)
        pins.push(...pinsOf(other))
      }
    }
    if (crossWires.length === 0) return []
    return computeNets(crossWires, pins).filter((n) => n.wireIds.length > 0)
  })

  /** Every net of the design: the boards' own nets plus the cross-board list. */
  const nets = computed<Net[]>(() => [
    ...boardNets.value.flatMap((bn) => bn.localNets),
    ...crossNets.value,
  ])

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

  /** Row-builder context shared by the per-board and cross-board lists. */
  interface RowCtx {
    names: Record<string, string>
    refOf: Map<string, string>
    wirePinIds: Set<string>
    pinLabel: (p: NetPin) => string | null
  }

  /**
   * One net list's rows: display names (automatic "Net N" numbering restarts
   * per list — Story 12.6), point labels and soldered-point segments.
   * `wires` is the pool segments resolve their wire shapes from; wire ids
   * are design-wide unique, so the cross-board list passes every board's
   * wires and each net finds its own.
   */
  function rowsFor(netList: Net[], wires: Wire[], boardIndex: number, ctx: RowCtx): NetRow[] {
    return netList.map((net, i) => {
      // Pad -> pin label for segment ends; a pad with no pin gets null (a
      // red X). Several pins on one pad: the first in net order wins.
      const labelsByPad = new Map<string, string>()
      for (const p of net.pins) {
        const label = ctx.pinLabel(p)
        const key = `${p.x},${p.y}`
        if (label !== null && !labelsByPad.has(key)) labelsByPad.set(key, label)
      }
      return {
        net,
        key: netKey(net),
        name: ctx.names[netKey(net)] || autoName(net, i, ctx.refOf, ctx.wirePinIds),
        points: netPointLabels(net, ctx.pinLabel),
        segments: netSegments(net, wires, (x, y) => labelsByPad.get(`${x},${y}`) ?? null),
        boardIndex,
      }
    })
  }

  /** The row-builder context for the active design (empty when none). */
  const rowCtx = computed<RowCtx>(() => {
    const design = workspace.activeDesign
    const components = design?.boards.flatMap((b) => b.components) ?? []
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
    return { names: design?.netNames ?? {}, refOf, wirePinIds, pinLabel }
  })

  /** Story 12.6: each board's own net rows, in board order. */
  const boardRows = computed<NetRow[][]>(() =>
    boardNets.value.map((bn, bi) => rowsFor(bn.localNets, bn.wires, bi, rowCtx.value)),
  )

  /**
   * Story 12.6: the cross-board nets as one list for the whole design —
   * every board's cross-board nets, in board order, numbered once. Their
   * rows carry boardIndex -1.
   */
  const crossRows = computed<NetRow[]>(() => {
    const design = workspace.activeDesign
    if (!design) return []
    if (crossNets.value.length === 0) return []
    return rowsFor(
      crossNets.value,
      design.boards.flatMap((b) => b.wires),
      -1,
      rowCtx.value,
    )
  })

  /** The net list rows: the boards' blocks, then the cross-board block. */
  const rows = computed<NetRow[]>(() => [
    ...boardRows.value.flat(),
    ...crossRows.value,
  ])

  /**
   * Story 12.6: the net-list export as titled sections — one per board, in
   * board order, then the cross-board section. Untouched template copper is
   * skipped (Story 12.8: an empty strip or bus has nothing to list); the
   * display filter stays display-only, exactly as in the flat export.
   */
  const exportSections = computed<NetListSection[]>(() => {
    const design = workspace.activeDesign
    if (!design) return []
    const listed = (list: NetRow[]) =>
      list
        .filter((r) => r.net.wireIds.length > 0 || r.net.pins.length > 0)
        .map((r) => ({ name: r.name, points: r.points }))
    const sections: NetListSection[] = boardNets.value.map((bn, i) => ({
      title: bn.board.name || design.title,
      entries: listed(boardRows.value[i] ?? []),
    }))
    sections.push({ title: 'Cross-board', entries: listed(crossRows.value) })
    return sections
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

  return { nets, rows, boardRows, crossRows, exportSections, setName }
}