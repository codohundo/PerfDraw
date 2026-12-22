import { pointOnPath, wirePath, type Wire } from './wire'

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
 */
export function computeNets(wires: Wire[], pins: NetPin[]): Net[] {
  const { find, union } = makeFinder()
  // Joint cluster node for a pad; via endpoints share a per-pad "pass-through"
  // node, so a chain of segments bending through the same pad stays one wire
  // (a node IN the wire) without ever merging into the pad's soldered joint.
  const cluster = (x: number, y: number): string => `c:${padKey(x, y)}`
  const viaNode = (x: number, y: number): string => `v:${padKey(x, y)}`
  const wireNodes = new Map<string, [string, string]>()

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
    const pts = wirePath(w.x1, w.y1, w.x2, w.y2, w.routing, w.bend)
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
      net = { wireIds: [], pads: [], pins: [] }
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
  for (const [root, pads] of padOf) netFor(root).pads.push(...pads.values())

  return [...netsByRoot.values()].sort(
    (n1, n2) =>
      (n1.pads[0]?.x ?? 0) - (n2.pads[0]?.x ?? 0) || (n1.pads[0]?.y ?? 0) - (n2.pads[0]?.y ?? 0),
  )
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
  const src = joints.length > 0 ? joints : net.pads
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