import { pointOnPath, wirePoints, type Wire, type WirePoint } from './wire'

/**
 * Net tracking (Epic 7.1). A net is everything electrically connected:
 * wires and the pins/wire-ends soldered together.
 *
 * Semantics (DesignDoc Stories 6.5/6.6/7.1):
 * - A wire segment always connects its two endpoints to each other.
 * - A JOINT endpoint (left-click, Story 6.5) solders to its pad: every
 *   joint and every component pin on that pad shares one net node.
 * - A VIA endpoint (right-click corner, Story 6.6) is NOT soldered: its
 *   pad forms no junction. Via ends share a pass-through node per pad, so
 *   a chain of segments bending through the pad stays one continuous wire,
 *   but a via never merges into the pad's soldered joint cluster.
 */

export interface NetPin {
  /** Physical pad coordinates of the pin. */
  x: number
  y: number
  /** Id of the placed component the pin belongs to. */
  componentId: string
  pinNumber: number
}

export interface NetPad {
  x: number
  y: number
  /** True when the net only touches this pad through a via (wire tip). */
  via: boolean
}

export interface Net {
  /** Ids of the wire segments in this net. */
  wireIds: string[]
  /** Pads the net touches (joint pads and via wire tips). */
  pads: NetPad[]
  /** Pins soldered into this net. */
  pins: NetPin[]
  /**
   * Story 12.8: the board template's internal-connection copper this net is
   * part of — the pads of every tie-point strip / bus group the net spans.
   * This is template copper, not solder: it never appears in `pads` (which
   * holds soldered points only). It gives a net of *only* untouched template
   * copper (an empty strip or bus) a stable, unique identity for `netKey`,
   * and lets highlighting light the whole strip, not just its soldered ends.
   * Empty for a perfboard net.
   */
  templatePads: NetPad[]
}

const padKey = (x: number, y: number): string => `${x},${y}`

/** Tiny union-find over string node ids. */
function makeFinder() {
  const parent = new Map<string, string>()
  function find(a: string): string {
    let root = a
    for (;;) {
      const p = parent.get(root)
      if (p === undefined) break
      if (p === root) break
      root = p
    }
    // Path compression.
    let cur = a
    while (cur !== root) {
      const p = parent.get(cur) as string
      parent.set(cur, root)
      cur = p
    }
    return root
  }
  function union(a: string, b: string): void {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  return { find, union }
}

/**
 * Compute the nets of a design. `pins` are the physical positions of all
 * placed component pins (both sides — pins are physical, like pads).
 *
 * Story 12.8: `groups` are the board template's internal connections — each
 * group is a set of pad coordinates that are always one node (a tie-point
 * strip of five, a bus group). They are unioned up front, on the same
 * union-find the wires use, so a wire or a pin landing anywhere in a strip or
 * a bus joins that net automatically. A perfboard has no groups (the default),
 * so this is a no-op for one.
 */
export function computeNets(
  wires: Wire[],
  pins: NetPin[],
  groups: Array<Array<{ x: number; y: number }>> = [],
): Net[] {
  const { find, union } = makeFinder()
  // Joint cluster node for a pad; via endpoints share a per-pad "pass-through"
  // node, so a chain of segments bending through the same pad stays one wire
  // (a node IN the wire) without ever merging into the pad's soldered joint.
  const cluster = (x: number, y: number): string => `c:${padKey(x, y)}`
  const viaNode = (x: number, y: number): string => `v:${padKey(x, y)}`
  const wireNodes = new Map<string, [string, string]>()

  // Story 12.8: union each internal-connection group's pad clusters into one
  // node before any wire is considered, so the template's copper is already
  // one net when a wire or pin lands in it.
  for (const group of groups) {
    for (let i = 1; i < group.length; i++) {
      union(cluster(group[0].x, group[0].y), cluster(group[i].x, group[i].y))
    }
  }

  // Epic 8 tweak: a pin (component pin or a pin the wiring tool added)
  // soldered on a pad also solders any wire tip landing on that pad — the
  // via tip joins the pad's joint cluster there. A via chain through a pad
  // with no pin still passes through untouched.
  const soldered = new Set<string>()
  for (const p of pins) soldered.add(padKey(p.x, p.y))
  for (const w of wires) {
    if (!w.via1) soldered.add(padKey(w.x1, w.y1))
    if (!w.via2) soldered.add(padKey(w.x2, w.y2))
  }

  for (const w of wires) {
    const a = w.via1 ? viaNode(w.x1, w.y1) : cluster(w.x1, w.y1)
    const b = w.via2 ? viaNode(w.x2, w.y2) : cluster(w.x2, w.y2)
    wireNodes.set(w.id, [a, b])
    union(a, b)
    if (w.via1 && soldered.has(padKey(w.x1, w.y1))) union(a, cluster(w.x1, w.y1))
    if (w.via2 && soldered.has(padKey(w.x2, w.y2))) union(b, cluster(w.x2, w.y2))
  }

  // A wire is copper lying on the board: every pad along its drawn path that
  // carries a pin is soldered to the wire there. So a pin placed mid-span
  // joins the wire's net — and two wires crossing at a pin-carrying pad share
  // that net too (Epic 8 follow-up).
  for (const w of wires) {
    const pts = wirePoints(w)
    const [a] = wireNodes.get(w.id) as [string, string]
    for (const p of pins) {
      if (pointOnPath(pts, p.x, p.y)) union(a, cluster(p.x, p.y))
    }
  }

  // Pins share their pad's cluster node (same pad = soldered together),
  // so no explicit unions are needed — the shared key is the node.
  const pinsByPad = new Map<string, NetPin[]>()
  for (const p of pins) {
    const key = padKey(p.x, p.y)
    const list = pinsByPad.get(key)
    if (list) list.push(p)
    else pinsByPad.set(key, [p])
  }

  // Bucket wires and pins by root.
  const netsByRoot = new Map<string, Net>()
  const netFor = (root: string): Net => {
    let net = netsByRoot.get(root)
    if (!net) {
      net = { wireIds: [], pads: [], pins: [], templatePads: [] }
      netsByRoot.set(root, net)
    }
    return net
  }
  // root -> (padKey -> pad entry). A pad touched both by a joint and by a
  // via tip counts as a joint (soldered beats routed-through).
  const padOf = new Map<string, Map<string, NetPad>>()
  const addPad = (root: string, x: number, y: number, via: boolean): void => {
    let pads = padOf.get(root)
    if (!pads) {
      pads = new Map()
      padOf.set(root, pads)
    }
    const key = padKey(x, y)
    const prev = pads.get(key)
    if (!prev) pads.set(key, { x, y, via })
    else if (!via) prev.via = false
  }

  for (const w of wires) {
    const [a, b] = wireNodes.get(w.id) as [string, string]
    const root = find(a)
    netFor(root).wireIds.push(w.id)
    addPad(root, w.x1, w.y1, w.via1 === true)
    addPad(root, w.x2, w.y2, w.via2 === true)
  }
  for (const [key, list] of pinsByPad) {
    const [x, y] = xy(key)
    const root = find(cluster(x, y))
    netFor(root).pins.push(...list)
    addPad(root, x, y, false)
  }
  // Story 12.8: every internal-connection group's pads ride along on its net
  // as template copper (templatePads). netFor creates the net for a group no
  // wire or pin has touched yet — an empty strip or bus — so it still has a
  // stable identity (netKey falls back to templatePads) and something to
  // highlight; the net-list filter hides those untouched nets.
  for (const group of groups) {
    if (group.length === 0) continue
    const root = find(cluster(group[0].x, group[0].y))
    const net = netFor(root)
    for (const p of group) net.templatePads.push({ x: p.x, y: p.y, via: false })
  }
  for (const [root, pads] of padOf) netFor(root).pads.push(...pads.values())

  return [...netsByRoot.values()].sort((n1, n2) => {
    // Story 12.8: order by the net's first copper point — a soldered pad, or
    // for a net of only untouched template copper, the group's first pad.
    const a = n1.pads[0] ?? n1.templatePads[0]
    const b = n2.pads[0] ?? n2.templatePads[0]
    return (a?.x ?? 0) - (b?.x ?? 0) || (a?.y ?? 0) - (b?.y ?? 0)
  })
}

/** "x,y" → [x, y] numbers. */
function xy(key: string): [number, number] {
  const [x, y] = key.split(',').map(Number)
  return [x, y]
}

/**
 * Stable identity for a net (Stories 7.2/7.3), used to key user-given names:
 * the sorted joint (soldered) pads of the net. Nets whose pads change get a
 * fresh identity and fall back to their automatic name — names follow the
 * copper, not the other way round.
 */
export function netKey(net: Net): string {
  const joints = net.pads.filter((p) => !p.via)
  let src = joints.length > 0 ? joints : net.pads
  // Story 12.8: a net of only untouched template copper (an empty strip or
  // bus) has no soldered pads; the group's own pads give it a stable, unique
  // identity, so two empty strips never share a key.
  if (src.length === 0) src = net.templatePads
  return [...src]
    .map((p) => padKey(p.x, p.y))
    .sort()
    .join(';')
}

/**
 * Display labels for a net's connection points: a pad carrying a component
 * pin is listed by its pin label (what `pinLabel` returns, e.g. "U0-1")
 * instead of its coordinates; plain pads keep `(x, y)`. Via tips are never
 * listed (they are routed-through, not soldered). Sorted and deduplicated —
 * several pins on one pad each get their own label.
 */
export function netPointLabels(net: Net, pinLabel: (pin: NetPin) => string | null): string[] {
  const pinsByPad = new Map<string, string[]>()
  for (const p of net.pins) {
    const label = pinLabel(p)
    if (!label) continue
    const key = padKey(p.x, p.y)
    const list = pinsByPad.get(key)
    if (list) list.push(label)
    else pinsByPad.set(key, [label])
  }
  const labels: string[] = []
  for (const pad of net.pads) {
    if (pad.via) continue
    const onPad = pinsByPad.get(padKey(pad.x, pad.y))
    if (onPad && onPad.length > 0) labels.push(...onPad)
    else labels.push(`(${pad.x}, ${pad.y})`)
  }
  return [...new Set(labels)].sort()
}

/**
 * The exported net list (Story 7.2): one net per line, `Name: point point …`
 * with the net's connection points (pin labels where there are pins, pad
 * coordinates otherwise) in the given order.
 */
export function netListText(entries: Array<{ name: string; points: string[] }>): string {
  return entries.map((e) => `${e.name}: ${e.points.join(' ')}`.trimEnd()).join('\n')
}

/**
 * One display segment of a net: a pair of soldered points joined by copper.
 * Each end carries a pin label when its pad has a pin, or null when the end
 * is a bare soldered joint — the net list renders null as a red X.
 */
export interface NetSegment {
  a: string | null
  b: string | null
}

/** A soldered point along a wire's path, with its display label. */
interface SolderPoint {
  x: number
  y: number
  /** Pin label, or null for a bare soldered joint (rendered as X). */
  label: string | null
  /** Distance along the path from the wire's first endpoint. */
  d: number
}

/** Distance along a polyline from its start to the point on it nearest (x, y). */
function distAlongPath(pts: WirePoint[], x: number, y: number): number {
  let acc = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const segLen = Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
    // The point is collinear on this leg (pointOnPath already passed).
    if (
      x >= Math.min(a.x, b.x) &&
      x <= Math.max(a.x, b.x) &&
      y >= Math.min(a.y, b.y) &&
      y <= Math.max(a.y, b.y)
    ) {
      return acc + Math.abs(x - a.x) + Math.abs(y - a.y)
    }
    acc += segLen
  }
  return acc
}

/**
 * Display segments for a net (net-list tweak): the net's copper as pairs of
 * soldered points. Each wire contributes its soldered points in path order —
 * its endpoints when they solder (a joint always; a via only when the pad
 * carries a pin) plus every pin soldered mid-span, so a wire crossing a pin
 * splits into (a, pin), (pin, b). Wires chained through a bare via pad (the
 * wire keeps going; the corner is routing, not a junction) merge into one
 * run, and the corner itself is not shown.
 *
 * `labelOfPad` returns the pin label on a pad, or null when the pad has no
 * pin — a bare joint end then becomes a null segment end (a red X).
 */
export function netSegments(
  net: Net,
  wires: Wire[],
  labelOfPad: (x: number, y: number) => string | null,
): NetSegment[] {
  const inNet = new Set(net.wireIds)
  const ws = wires.filter((w) => inNet.has(w.id))

  // Soldered points per wire, ordered along the path (end1 -> end2).
  const points: SolderPoint[][] = ws.map((w) => {
    const path = wirePoints(w)
    const end = (x: number, y: number, via: boolean, d: number): SolderPoint | null => {
      const label = labelOfPad(x, y)
      if (label !== null) return { x, y, label, d } // pin on the pad: soldered
      if (!via) return { x, y, label: null, d } // bare joint: X end
      return null // via over a bare pad: pass-through, not a junction
    }
    const list: SolderPoint[] = []
    const a = end(w.x1, w.y1, w.via1 === true, 0)
    if (a) list.push(a)
    for (const p of net.pins) {
      if ((p.x === w.x1 && p.y === w.y1) || (p.x === w.x2 && p.y === w.y2)) continue
      if (!pointOnPath(path, p.x, p.y)) continue
      const label = labelOfPad(p.x, p.y)
      if (label === null) continue
      list.push({ x: p.x, y: p.y, label, d: distAlongPath(path, p.x, p.y) })
    }
    const b = end(w.x2, w.y2, w.via2 === true, distAlongPath(path, w.x2, w.y2))
    if (b) list.push(b)
    return list.sort((m, n) => m.d - n.d)
  })

  // Wire ends whose via passes over a bare pad: the links of a run.
  const passEnds = new Map<string, Array<{ i: number; end: 0 | 1 }>>()
  const addPass = (x: number, y: number, i: number, end: 0 | 1): void => {
    const key = padKey(x, y)
    const list = passEnds.get(key)
    if (list) list.push({ i, end })
    else passEnds.set(key, [{ i, end }])
  }
  ws.forEach((w, i) => {
    if (w.via1 && labelOfPad(w.x1, w.y1) === null) addPass(w.x1, w.y1, i, 0)
    if (w.via2 && labelOfPad(w.x2, w.y2) === null) addPass(w.x2, w.y2, i, 1)
  })

  // Walk each run, orienting wires so the points read along the copper, and
  // emit consecutive pairs. (Three or more wire ends at one bare pad branch
  // the run; the walk then chains them in discovery order.)
  const used = new Set<number>()
  const segments: NetSegment[] = []
  for (let start = 0; start < ws.length; start++) {
    if (used.has(start)) continue
    used.add(start)
    const runPts: SolderPoint[] = []
    let cur = start
    let prevEnd: 0 | 1 | null = null
    let first = true
    for (;;) {
      const w = ws[cur]
      const pass0 = w.via1 === true && labelOfPad(w.x1, w.y1) === null
      const pass1 = w.via2 === true && labelOfPad(w.x2, w.y2) === null
      let list = points[cur]
      if (!first && prevEnd === 1) list = [...list].reverse()
      else if (first && pass0 && !pass1) list = [...list].reverse()
      runPts.push(...list)
      let next: { i: number; end: 0 | 1 } | null = null
      for (const end of [0, 1] as const) {
        if (next) break
        const key = padKey(end === 0 ? w.x1 : w.x2, end === 0 ? w.y1 : w.y2)
        for (const e of passEnds.get(key) ?? []) {
          if (e.i !== cur && !used.has(e.i)) {
            next = e
            break
          }
        }
      }
      if (!next) break
      used.add(next.i)
      prevEnd = next.end
      first = false
      cur = next.i
    }
    // A run may end at a bare via tip: the wire stops there without soldering
    // to anything (e.g. a chain interrupted by Escape). The tip is the end of
    // the copper, so it shows as a bare (X) point — unless the run has no
    // soldered points at all, which stays "no junctions".
    const last = ws[cur]
    const dangling = (end: 0 | 1): boolean => {
      const via = end === 0 ? last.via1 === true : last.via2 === true
      if (!via) return false
      const x = end === 0 ? last.x1 : last.x2
      const y = end === 0 ? last.y1 : last.y2
      if (labelOfPad(x, y) !== null) return false
      // Only dangling when no other wire's end continues through the pad.
      return !ws.some((w, i) => i !== cur && ((w.x1 === x && w.y1 === y) || (w.x2 === x && w.y2 === y)))
    }
    if (runPts.length > 0) {
      // The walk orients every wire entry-first, so a run's dangling bare end
      // is always the tail: the last wire's end opposite the entry — or, for
      // a lone wire, whichever end dangles (a lone wire drawn end0-first with
      // a bare end0 was reversed by the walk, so its tail is still end0).
      const tailDangles =
        prevEnd === null
          ? dangling(0) || dangling(1) // lone wire: either end may dangle
          : dangling(prevEnd === 0 ? 1 : 0)
      if (tailDangles) {
        const end: 0 | 1 = prevEnd === null ? (dangling(0) ? 0 : 1) : prevEnd === 0 ? 1 : 0
        runPts.push({
          x: end === 0 ? last.x1 : last.x2,
          y: end === 0 ? last.y1 : last.y2,
          label: null,
          d: Number.MAX_SAFE_INTEGER,
        })
      }
    }
    for (let i = 0; i + 1 < runPts.length; i++) {
      segments.push({ a: runPts[i].label, b: runPts[i + 1].label })
    }
  }
  return segments
}

/**
 * Story 12.6: the highlight closure of one net — the net's own key plus
 * every net electrically connected to it through a shared pad, transitively
 * (board net to cross-board net to another board's net, and onward).
 *
 * Two nets are adjacent when they share a SOLDERED pad: a via tip passes
 * over a pad without soldering (Story 6.6), so via-only sharing never
 * connects. Template copper is not solder either, so templatePads stay out
 * of the adjacency. The closure runs a BFS over that pad-sharing adjacency
 * across all the design's nets, computed at highlight time.
 */
export function netClosureKeys(nets: Net[], key: string): Set<string> {
  const start = nets.findIndex((net) => netKey(net) === key)
  const out = new Set<string>()
  if (start < 0) return out
  // pad -> the nets soldered onto it
  const byPad = new Map<string, number[]>()
  nets.forEach((net, i) => {
    for (const p of net.pads) {
      if (p.via) continue
      const k = padKey(p.x, p.y)
      const list = byPad.get(k)
      if (list) list.push(i)
      else byPad.set(k, [i])
    }
  })
  const queue = [start]
  const seen = new Set<number>([start])
  while (queue.length > 0) {
    const i = queue.pop() as number
    out.add(netKey(nets[i]))
    for (const p of nets[i].pads) {
      if (p.via) continue
      for (const j of byPad.get(padKey(p.x, p.y)) ?? []) {
        if (!seen.has(j)) {
          seen.add(j)
          queue.push(j)
        }
      }
    }
  }
  return out
}

/** One export section of the net-list export (Story 12.6). */
export interface NetListSection {
  /** Section title — a board's name, or "Cross-board" for the cross list. */
  title: string
  entries: Array<{ name: string; points: string[] }>
}

/**
 * Story 12.6: the net-list export as titled sections — one per board, in
 * board order, plus the cross-board section. The title leads the section and
 * a blank line separates sections; the entries within each section format
 * exactly as the flat list always did, so a single-board export reads as
 * before apart from its title line.
 */
export function netListSectionsText(sections: NetListSection[]): string {
  const blocks: string[] = []
  for (const s of sections) {
    if (s.entries.length === 0) continue
    const body = netListText(s.entries)
    blocks.push(body ? `${s.title}\n${body}` : s.title)
  }
  return blocks.join('\n\n')
}