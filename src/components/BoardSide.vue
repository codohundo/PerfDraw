<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import {
  lowestPinOffset,
  placedGeometry,
  sideHasPads,
  type BoardState,
  type Rotation,
} from '../stores/board'
import {
  wireColorHex,
  wirePath,
  wirePoints,
  WIRE_SIZES,
  type ManhattanBend,
  type Wire,
  type WireRouting,
} from '../model/wire'
import { netClosureKeys, netKey, type Net } from '../model/nets'
import { pinLabelPlacement } from '../model/component'
import { getBoardTemplate } from '../model/boardTemplates'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'

/**
 * One side of the perfboard rendered as an SVG pad grid (Stories 3.1/3.2).
 * One user unit = one pad pitch (0.1"). The bottom side passes mirror=true
 * so content appears flipped, as it does through the board.
 *
 * Placed components (Epic 5): this side's components draw solid; the other
 * side's draw as a faded see-through footprint (Story 5.2). `ghost` is the
 * pending component following the cursor in this pane (Story 5.3).
 *
 * Wires (Epic 6) draw the same way: solid on their own side, faded
 * see-through on the other (Story 6.4). `wirePreview` is the rubber-band
 * line from the wire's start point to the cursor while drawing.
 */
const props = defineProps<{
  /** The design's boards, in board order (Story 12.6: one pane draws them
   *  all; each board's template resolves through getBoardTemplate). */
  boards: BoardState[]
  /**
   * Story 12.6: the design's nets — the boards' own nets plus the
   * cross-board list — from the one shared computation (useDesignNets) the
   * net list and export use, so hover highlight, list and export can never
   * disagree. The pane no longer computes nets of its own.
   */
  nets: Net[]
  /**
   * Story 12.5: which side of each board carries the golden pad ring comes
   * from the board's own padsTop/padsBottom (sideHasPads) — the pane passes
   * its side via `mirror`. This controls only the golden ring rendering (and,
   * in the workspace, where parts may be placed) — never the black hole,
   * which follows each board's showHoles toggle.
   */
  mirror: boolean
  /**
   * The design's mirror axis (Story 12.6's whole-set model): the bottom
   * pane reflects EVERY display coordinate through it —
   * display = 2 * mirrorAxis - physical — so the whole arrangement mirrors
   * as one piece (an E-shaped set of boards reads as a 3 from underneath)
   * and cross-board wires line up. The workspace owns the axis; both panes
   * receive the same value.
   */
  mirrorAxis: number
  viewBox: string
  label: string
  /**
   * The design's title. Multi-board designs label each board off its top
   * corner with its name (Story 12.6: the first board's name is empty and
   * falls back to the design title); the workspace passes the active
   * design's title.
   */
  designTitle: string
  ghost: { x: number; y: number } | null
  ghostRotation: Rotation
  wirePreview: {
    x1: number
    y1: number
    x2: number
    y2: number
    routing: WireRouting
    bend: ManhattanBend
  } | null
  /**
   * Story 7.1/7.3: the netKey to highlight, shared through the ui store so
   * BOTH panes and the net list panel light up together. null clears it.
   */
  highlightKey: string | null
}>()

const emit = defineEmits<{
  /**
   * Epic 8: a left press landed on a wire in wire mode. The workspace
   * solders the closest pad of that wire (joining the net) and starts a new
   * chain from it.
   */
  (e: 'wire-press', wireId: string, side: 'top' | 'bottom', event: MouseEvent): void
  /**
   * Story 8.8: a left press landed on a grab node (select mode). The
   * workspace drags that point of the wire to new pads; a press that never
   * travels pins the wire instead (Story 8.3).
   */
  (e: 'node-drag', wireId: string, kind: 'start' | 'end' | 'bend', event: MouseEvent): void
  /**
   * Story 8.7: a left press landed on a placed component (select mode). The
   * workspace drags that component to a new spot; a press that never travels
   * pins the component instead (Story 8.3).
   */
  (e: 'comp-drag', id: string, event: MouseEvent): void
}>()

const library = useLibraryStore()
const ui = useUiStore()
const mySide = props.mirror ? 'bottom' : 'top'

/**
 * Physical x → this pane's display x. The bottom pane reflects the WHOLE
 * design through the one mirror axis (Story 12.6's whole-set model): every
 * board, pad, wire end and label transforms through the same reflection, so
 * the arrangement mirrors as one piece and anything spanning boards stays
 * aligned. The axis cancels out of what is visible (the viewBox reflects
 * through the same axis) — it only has to be consistent, and stable.
 */
function screenX(x: number): number {
  return props.mirror ? 2 * props.mirrorAxis - x : x
}

/**
 * Multi-board designs label each board off its top corner: top-left on the
 * top pane, top-right on the bottom. The bottom pane reflects the whole
 * design, so the label hangs off the reflected body's screen-right edge —
 * the reflection of the physical left edge. Empty for single-board designs:
 * with one board the board IS the design, and the pane already says so.
 */
const boardLabels = computed(() => {
  if (props.boards.length < 2) return []
  return props.boards.map((b, i) => ({
    i,
    text: b.name || props.designTitle,
    // Top pane: the body's left edge. Bottom pane: the reflected body's
    // RIGHT edge — reflection maps the physical left edge to the right, so
    // display = 2*axis - (originX - border.left).
    x: props.mirror
      ? 2 * props.mirrorAxis - b.originX + b.border.left
      : b.originX - b.border.left,
    y: b.originY - b.border.top - 0.35,
    anchor: props.mirror ? 'end' : 'start',
  }))
})

/** Story 12.6: one board's pad set, in this pane's display coordinates. */
interface PadSpot {
  x: number
  y: number
  /** Whether this pad's board renders the black drill hole. */
  holes: boolean
}

function padPositions(b: BoardState): PadSpot[] {
  const list: PadSpot[] = []
  // Story 12.8: a breadboard template supplies the hole set (with its bus
  // group gaps and the centre channel left empty); a perfboard is the full
  // rectangle. Template holes are local (0-based); the board places them at
  // its origin, and screenX mirrors the bottom pane as always.
  const t = getBoardTemplate(b.template)
  if (t) {
    for (const [x, y] of t.pads) {
      list.push({ x: screenX(b.originX + x), y: b.originY + y, holes: b.showHoles })
    }
    return list
  }
  for (let y = b.originY; y < b.originY + b.height; y++) {
    for (let x = b.originX; x < b.originX + b.width; x++) {
      list.push({ x: screenX(x), y, holes: b.showHoles })
    }
  }
  return list
}

/** The golden ring follows this side's pad setting, board by board. */
const padRings = computed(() =>
  props.boards.filter((b) => sideHasPads(b, mySide)).flatMap(padPositions),
)

/** The black drill hole follows each board's own holes toggle. */
const padHoles = computed(() =>
  props.boards.filter((b) => b.showHoles).flatMap(padPositions),
)

/**
 * Story 12.8: the breadboard's drawn markings — the centre channel groove and
 * the power-bus rail lines (red +, blue -), one set per breadboard board.
 * Both are full-width horizontal bands, so the bottom pane's mirror leaves
 * them visually unchanged. Boards without a template draw neither.
 */
const bbDecor = computed(() => {
  const out: Array<{
    key: string
    channel: { x: number; y: number; w: number; h: number }
    buses: Array<{ x1: number; x2: number; y: number; color: string }>
  }> = []
  props.boards.forEach((b, i) => {
    const t = getBoardTemplate(b.template)
    if (!t) return
    // Same extent as the board body rect: the bottom pane reflects the
    // whole design, so the body's left edge lands at 2*axis - physical
    // right edge (Story 12.6).
    const x = props.mirror
      ? 2 * props.mirrorAxis - b.originX - b.width + 1 - b.border.right
      : b.originX - b.border.left
    const w = b.width - 1 + b.border.left + b.border.right
    out.push({
      key: `bb${i}`,
      channel: {
        x,
        // The groove covers the empty channel rows, half a pitch beyond each end.
        y: b.originY + t.channel.y0 - 0.5,
        w,
        h: t.channel.y1 - t.channel.y0 + 1,
      },
      buses: t.busRows.map((row) => ({
        x1: x,
        x2: x + w,
        y: b.originY + row.y,
        color: row.color,
      })),
    })
  })
  return out
})

/**
 * Story 12.5: the pad mark is drawn as two independent pieces so the golden
 * ring and the black drill hole can be switched (and sized) apart — the ring
 * follows this side's pad setting (board by board), the hole each board's
 * `showHoles` toggle:
 *   ring + hole  -> hollow gold ring + a smaller dark dot in the centre
 *   ring, no hole -> a solid golden pad (filled in, no black dot)
 *   hole, no ring -> just the dark dot
 *   neither      -> nothing draws
 */
const PAD_RADIUS = 0.3
/** The black drill hole, at 60% of the pad's radius. */
const HOLE_RADIUS = PAD_RADIUS * 0.6
/**
 * The golden ring's outer edge keeps the pad's original footprint (the old
 * 0.3 radius plus half the old 0.12 stroke). Its inner edge is pulled in to
 * MEET the hole exactly, so no board shows between the dot and the copper. A
 * stroke of width W centred on radius R spans [R - W/2, R + W/2]; solving for
 * inner = HOLE_RADIUS and outer = PAD_OUTER_RADIUS gives the two below.
 */
const PAD_OUTER_RADIUS = PAD_RADIUS + 0.06
const PAD_RING_RADIUS = (PAD_OUTER_RADIUS + HOLE_RADIUS) / 2
const PAD_RING_STROKE = PAD_OUTER_RADIUS - HOLE_RADIUS

interface DrawnComponent {
  id: string
  seeThrough: boolean
  pins: Array<{ x: number; y: number; number: number; name: string; pad: string }>
  outline: string
  label: string
  labelX: number
  labelY: number
  /** Instance name (library part name as fallback) along the bottom edge. */
  partName: string
  partNameX: number
  partNameY: number
  /**
   * Story 10.7: per-pin label placement, resolved from the part's anchor +
   * direction settings — screen-relative, so both panes place labels
   * identically (the same convention as every other board label).
   */
  pinLabel: { dx: number; dy: number; rotation: number; textAnchor: 'start' | 'end' }
}

const drawn = computed<DrawnComponent[]>(() => {
  const out: DrawnComponent[] = []
  // Story 12.6: every board's components draw, each through its own
  // board's mirror transform.
  for (const b of props.boards) {
  for (const placed of b.components) {
    // Look up the full library entry (not just visible ones) so layouts
    // keep working when a part is tombstoned (Story 4.6).
    const comp = library.components.find((c) => c.guid === placed.guid)
    if (!comp) continue
    const geo = placedGeometry(comp, placed)
    // Label anchor: centred over the part's bounding box (outline + pins),
    // just above its top edge. The component origin is arbitrary — editor
    // parts anchor wherever their author drew — so the label follows the
    // drawn body, not the origin.
    const boxXs = [...geo.pins.map((p) => p.x), ...geo.outline.map((p) => p.x)]
    const boxYs = [...geo.pins.map((p) => p.y), ...geo.outline.map((p) => p.y)]
    const hasBox = boxXs.length > 0
    const labelX = hasBox
      ? screenX((Math.min(...boxXs) + Math.max(...boxXs)) / 2)
      : screenX(placed.x)
    // A hair off the top border: the text baseline sits 0.15 units above the
    // box top, so the label reads as attached to the package.
    const labelY = hasBox ? Math.min(...boxYs) - 0.15 : placed.y - 0.7
    // Story 10.7: the part chooses where its pin labels anchor and which way
    // they run. Placement is screen-relative — identical on both panes, like
    // every other board label (they read normally through the board, they
    // are annotations, not silkscreen).
    const pinLabel = pinLabelPlacement(comp.pinLabelAnchor, comp.pinLabelDirection)
    out.push({
      id: placed.id,
      seeThrough: placed.side !== mySide,
      pins: geo.pins.map((p) => ({
        x: screenX(p.x),
        y: p.y,
        number: p.number,
        name: p.name,
        pad: `${p.x},${p.y}`,
      })),
      outline: geo.outline.map((p) => `${screenX(p.x)},${p.y}`).join(' '),
      // Story 5.4: the instance's reference designator (U0, R1, …); older
      // instances saved before designators existed fall back to the name.
      label: placed.ref || comp.name,
      labelX,
      labelY,
      // The instance's name (editable in the component list) along the
      // bottom edge; instances saved before names existed fall back to the
      // library part name. Same hair's-below-the-box treatment as the top
      // label, mirrored.
      partName: placed.name || comp.name,
      partNameX: labelX,
      partNameY: hasBox ? Math.max(...boxYs) + 0.85 : placed.y + 1.4,
      pinLabel,
    })
  }
  }
  // See-through footprints first, solid ones on top.
  out.sort((a, z) => Number(a.seeThrough) - Number(z.seeThrough))
  return out
})

const ghostDrawn = computed(() => {
  const comp = library.pendingComponent
  if (!props.ghost || !comp) return null
  // The ghost's spot is already physical (the workspace undoes the pane's
  // reflection before snapping), so it draws through the one reflection.
  // Anchor the ghost so the lowest-numbered pin sits on the cursor pad.
  const off = lowestPinOffset(comp, props.ghostRotation)
  const geo = placedGeometry(comp, {
    x: props.ghost.x - off.x,
    y: props.ghost.y - off.y,
    rotation: props.ghostRotation,
  })
  return {
    pins: geo.pins.map((p) => ({ x: screenX(p.x), y: p.y })),
    outline: geo.outline.map((p) => `${screenX(p.x)},${p.y}`).join(' '),
  }
})

interface DrawnWire {
  id: string
  points: string
  stroke: string
  width: number
  /** Invisible click/hover strip width — never thinner than the visible stroke. */
  hitWidth: number
  seeThrough: boolean
}

/**
 * Physical path points → this pane's display coordinates. One reflection
 * for the whole design (Story 12.6), so a wire drawn across boards takes
 * the same transform as everything else and stays aligned end to end.
 */
function pathPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  routing: WireRouting,
  bend: ManhattanBend | undefined,
  mid?: { x: number; y: number },
): string {
  return wirePath(x1, y1, x2, y2, routing, bend, mid)
    .map((p) => `${screenX(p.x)},${p.y}`)
    .join(' ')
}

const drawnWires = computed<DrawnWire[]>(() =>
  props.boards.flatMap((b) =>
    b.wires.map((w) => ({
      id: w.id,
      points: pathPoints(w.x1, w.y1, w.x2, w.y2, w.routing, w.bend, w.mid),
      stroke: wireColorHex(w.color),
      width: WIRE_SIZES[w.size],
      hitWidth: Math.max(WIRE_SIZES[w.size], 0.8),
      seeThrough: w.side !== mySide,
    })),
  ),
)

const previewDrawn = computed(() => {
  const p = props.wirePreview
  if (!p) return null
  // Story 12.6: one reflection covers the whole design, so a rubber band
  // stretched across boards draws aligned end to end.
  const points = wirePath(p.x1, p.y1, p.x2, p.y2, p.routing, p.bend)
    .map((pt) => `${screenX(pt.x)},${pt.y}`)
    .join(' ')
  return {
    points,
    anchorX: screenX(p.x1),
    anchorY: p.y1,
  }
})

interface JointPin {
  key: string
  x: number
  y: number
}

/**
 * Story 6.5: a joint (left-clicked) wire end puts a single pin on its pad,
 * in the normal pin colour, on BOTH panes at full colour — these are real
 * soldered pins (net junctions), not wire-coloured decoration. Story 6.6: a
 * via (right-clicked) end is just a corner in the wire, so only joints are
 * collected here.
 *
 * Epic 8 follow-up (Story 8.5 testing): only joints on pads that actually
 * carry a component pin are drawn. Epic 8's wiring pins make that the normal
 * case, but deleting a pin instance leaves its wires soldered to a now-pinless
 * pad (Story 8.6 removes them); drawing the circle there kept a gold pin on
 * the board with no pin behind it. A pinless soldered end is a bare joint —
 * the net list shows it as a red X — so the board shows no circle either.
 */
/** Pads carrying a component pin — any instance, either side, any board. */
const pinPads = computed(() => {
  const set = new Set<string>()
  for (const b of props.boards) {
    for (const placed of b.components) {
      const comp = library.components.find((c) => c.guid === placed.guid)
      if (!comp) continue
      for (const p of placedGeometry(comp, placed).pins) {
        set.add(`${p.x},${p.y}`)
      }
    }
  }
  return set
})

const jointPins = computed<JointPin[]>(() => {
  const pins = pinPads.value
  const joints = new Map<string, JointPin>()
  for (const b of props.boards) {
    for (const w of b.wires) {
      const ends: Array<[number, number, boolean | undefined]> = [
        [w.x1, w.y1, w.via1],
        [w.x2, w.y2, w.via2],
      ]
      for (const [x, y, via] of ends) {
        if (via) continue
        const key = `${x},${y}`
        if (!pins.has(key)) continue
        if (!joints.has(key)) joints.set(key, { key, x: screenX(x), y })
      }
    }
  }
  return [...joints.values()]
})

interface GrabNode {
  wireId: string
  kind: 'start' | 'end' | 'bend'
  key: string
  /** Display coordinates in this pane. */
  x: number
  y: number
}

/**
 * Story 8.8: in select mode, corners that carry no pin show a small grab
 * node — via corners, Manhattan bends and wire ends that are not on a pin —
 * so they are easy to spot and drag. Points on pin-carrying pads get no
 * node: the pin is the anchor there. A wire's bend is its explicit `mid`
 * point when it has one, else the derived L corner.
 */
const grabNodes = computed<GrabNode[]>(() => {
  if (ui.mode !== 'select') return []
  const pins = pinPads.value
  const out: GrabNode[] = []
  for (const b of props.boards) {
    for (const w of b.wires) {
      // The other side's wires are ghosts (Story 8.9): no grab nodes either,
      // so they never sit on top of — and swallow clicks meant for — the
      // near side.
      if (w.side !== mySide) continue
      const pts = wirePoints(w)
      const kinds: Array<'start' | 'end' | 'bend'> =
        pts.length === 3 ? ['start', 'bend', 'end'] : ['start', 'end']
      pts.forEach((p, i) => {
        const kind = kinds[i]
        if (pins.has(`${p.x},${p.y}`)) return
        out.push({
          wireId: w.id,
          kind,
          key: `${w.id}:${kind}`,
          x: screenX(p.x),
          y: p.y,
        })
      })
    }
  }
  return out
})

/** Story 8.8: a grab node press starts the workspace's drag; the node
 *  swallows the press so the pane's select-click (unpin) doesn't fire. */
function onNodeMouseDown(
  wireId: string,
  kind: 'start' | 'end' | 'bend',
  event: MouseEvent,
): void {
  if (library.pendingComponent) return // placing a component takes the click
  if (ui.mode !== 'select') return
  event.stopPropagation()
  emit('node-drag', wireId, kind, event)
}

// --- Epic 7.1: net tracking + hover highlight ---

// Story 12.6: the nets arrive as a prop — the one shared computation
// (useDesignNets) the net list and export use — so hover highlight, list and
// export can never disagree, and cross-board nets carry the pins of every
// board they touch.

const netOfWire = computed(() => {
  const m = new Map<string, Net>()
  for (const n of props.nets) for (const id of n.wireIds) m.set(id, n)
  return m
})

// Epic 8 hover model: what a plain hover highlights depends on the
// "shift to highlight" setting — unchecked lights up the whole net, checked
// lights up just the segment under the cursor — and holding Shift flips
// either way. The local hover refs react to Shift being pressed or released
// mid-hover; the resulting target is shared through the ui store so the
// other pane and the net list panel highlight together (Story 7.3 sync).
const hoveredWire = ref<string | null>(null)
const hoveredPad = ref<string | null>(null)

/**
 * What this pane last wrote to the shared highlight ('net' or 'wire'). Both
 * panes write the same store fields, so the fall-through (nothing hovered
 * here) must only clear a segment highlight this pane set — otherwise an
 * idle pane's watcher would wipe the highlight the other pane just raised
 * (e.g. when Shift flips the mode mid-hover).
 */
let myHoverTarget: 'net' | 'wire' | null = null

watchEffect(() => {
  const wireId = hoveredWire.value
  if (wireId !== null) {
    const net = netOfWire.value.get(wireId) ?? null
    if (ui.shiftHeld === ui.shiftToHighlight) {
      ui.setHoverNetKey(net ? netKey(net) : null)
      myHoverTarget = 'net'
    } else {
      ui.setHoverWireId(wireId)
      myHoverTarget = 'wire'
    }
    return
  }
  const pad = hoveredPad.value
  if (pad !== null) {
    // A pad has no "segment": pad hover always shows the whole net. Story
    // 12.8: template copper (a strip or bus pad) counts too, so hovering an
    // untouched breadboard hole still lights its strip's net.
    const net =
      props.nets.find(
        (n) =>
          n.pins.some((p) => `${p.x},${p.y}` === pad) ||
          n.pads.some((p) => !p.via && `${p.x},${p.y}` === pad) ||
          n.templatePads.some((p) => `${p.x},${p.y}` === pad),
      ) ?? null
    ui.setHoverNetKey(net ? netKey(net) : null)
    myHoverTarget = 'net'
    return
  }
  ui.setHoverNetKey(null)
  // Clear a stale segment highlight — but only one this pane raised, so the
  // hover never outlives the mouse and the other pane's hover survives.
  if (myHoverTarget === 'wire') {
    ui.setHoverWireId(null)
    myHoverTarget = null
  }
})

function hoverWire(id: string | null): void {
  hoveredWire.value = id
  if (id !== null) hoveredPad.value = null
}

function hoverPad(pad: string | null): void {
  hoveredPad.value = pad
  if (pad !== null) hoveredWire.value = null
}

// --- Epic 8: select mode (Story 8.3) ---

/**
 * A left press on a wire: in select mode it pins/unpins the selection; in
 * wire mode the workspace takes over (splice + chain start). While placing a
 * component the click must reach the pane instead, so it is not intercepted.
 */
function onWireMouseDown(wireId: string, event: MouseEvent): void {
  if (library.pendingComponent) return
  event.stopPropagation()
  if (ui.mode === 'select') {
    // Story 8.4: Ctrl/Cmd-click adds the wire to the selection.
    ui.togglePinned({ kind: 'wire', id: wireId }, event.ctrlKey || event.metaKey)
    return
  }
  emit('wire-press', wireId, mySide, event)
}

/**
 * One pin's board label: its number and, when the pin carries a name and
 * the setting is on, the name beside it ("3 Q" style). Empty when both
 * label fields are off or the pin has nothing to say.
 */
function pinText(pin: { number: number; name: string }): string {
  const parts: string[] = []
  if (ui.labels.pinNumbers) parts.push(String(pin.number))
  if (ui.labels.pinNames && pin.name) parts.push(pin.name)
  return parts.join(' ')
}

/**
 * A left press on a component: select mode starts a move drag (Story 8.7) —
 * a press that never travels is a click and pins the component (Story 8.3,
 * decided by the workspace on mouse-up). Wire mode lets the click bubble to
 * the pane so a wire starts on the nearest pad; placing a component also
 * bubbles (the click places it).
 */
function onCompMouseDown(id: string, event: MouseEvent): void {
  if (library.pendingComponent) return
  if (ui.mode !== 'select') return
  event.stopPropagation()
  emit('comp-drag', id, event)
}

/**
 * Epic 8: a pinned wire keeps its whole net highlighted (Story 8.3); a net
 * pinned from its net-list row highlights itself (Story 8.5). With a
 * multi-selection (Story 8.4) the first net-shaped entry wins the highlight —
 * the other pins still ring their own items.
 */
const pinnedNetKey = computed(() => {
  for (const p of ui.pinned) {
    if (p.kind === 'net') return p.id
  }
  for (const p of ui.pinned) {
    if (p.kind !== 'wire') continue
    const net = props.nets.find((n) => n.wireIds.includes(p.id))
    if (net) return netKey(net)
  }
  return null
})

/**
 * Epic 8: a pinned component keeps its pins ringed (Story 8.3); Story 8.4
 * rings every pinned component's pins on this side. Story 9.5 adds the
 * component-list row hover: the hovered component rings too, so the list and
 * the board light each other up like the net list does.
 */
const pinnedCompPins = computed(() => {
  const ids = new Set(ui.pinned.filter((p) => p.kind === 'component').map((p) => p.id))
  if (ui.hoverComponentId) ids.add(ui.hoverComponentId)
  if (ids.size === 0) return null
  const pins: { x: number; y: number }[] = []
  for (const d of drawn.value) {
    if (!ids.has(d.id)) continue
    for (const pin of d.pins) pins.push({ x: pin.x, y: pin.y })
  }
  return pins.length > 0 ? pins : null
})

/** The hover highlight falls back to the pinned one when nothing is hovered. */
const effectiveHighlightKey = computed(() => props.highlightKey ?? pinnedNetKey.value)

/**
 * Epic 8: the single-segment highlight — one wire plus its two endpoint
 * pads, used when the hover targets the segment instead of the whole net.
 */
const segHi = computed(() => {
  const id = ui.hoverWireId
  if (!id) return null
  // Story 12.6: the hovered wire lives on one of the boards; find it — its
  // endpoints draw through the design's one reflection.
  let w: Wire | null = null
  for (const b of props.boards) {
    const found = b.wires.find((wire) => wire.id === id)
    if (found) {
      w = found
      break
    }
  }
  const drawnWire = drawnWires.value.find((dw) => dw.id === id)
  if (!w || !drawnWire) return null
  return {
    wire: drawnWire,
    pads: [
      { x: screenX(w.x1), y: w.y1, via: w.via1 === true },
      { x: screenX(w.x2), y: w.y2, via: w.via2 === true },
    ],
  }
})

/**
 * Screen-coordinate highlight bundle for the highlighted net — and, since
 * Story 12.6, its whole closure: every net electrically connected to it
 * through a shared soldered pad (board net to cross-board net to another
 * board's net, and onward) lights together, computed at highlight time over
 * the pad-sharing adjacency of all the design's nets.
 */
const netHi = computed(() => {
  const key = effectiveHighlightKey.value
  if (!key) return null
  const keys = netClosureKeys(props.nets, key)
  if (keys.size === 0) return null
  const closure = props.nets.filter((n) => keys.has(netKey(n)))
  const wireIds = new Set<string>()
  for (const n of closure) for (const id of n.wireIds) wireIds.add(id)
  // Story 12.8: light the template copper too — the whole tie-point strip or
  // bus the net spans — not just its soldered ends. A pad soldered into the
  // template appears in both lists, so dedupe by pad (the circles key on it).
  const seen = new Set<string>()
  const pads: Array<{ x: number; y: number; via: boolean }> = []
  // Story 12.6: one reflection covers every pad and pin — the highlighted
  // nets may span boards once cross-board wiring exists, and the whole
  // design transforms as one piece.
  for (const n of closure) {
    for (const p of [...n.pads, ...n.templatePads]) {
      const k = `${p.x},${p.y}`
      if (seen.has(k)) continue
      seen.add(k)
      pads.push({ x: screenX(p.x), y: p.y, via: p.via })
    }
  }
  const pins: Array<{ x: number; y: number }> = []
  const seenPins = new Set<string>()
  for (const n of closure) {
    for (const p of n.pins) {
      // A pin on a pad two closure nets share (a cross-board net and its
      // board's net both carry it) draws once.
      const k = `${p.x},${p.y}`
      if (seenPins.has(k)) continue
      seenPins.add(k)
      pins.push({ x: screenX(p.x), y: p.y })
    }
  }
  return {
    wires: drawnWires.value.filter((w) => wireIds.has(w.id)),
    pads,
    pins,
  }
})
</script>

<template>
  <div class="side">
    <div class="side-label">{{ label }}</div>
    <svg class="side-svg" :viewBox="viewBox" preserveAspectRatio="xMidYMid meet">
      <!-- Board body: one rect per board (Story 12.6) — the pad array plus
           the per-side border (Story 12.3; the classic 1.5-pad margin is the
           default). Each margin measures from the EDGE PAD CENTRES, so the
           rect spans [originX-left, originX+width-1+right] —
           width-1+left+right wide, NOT width+2*margin (the old code made the
           right/bottom margins a pitch fatter than the left/top ones). Pads
           draw through screenX(), and the bottom pane reflects the WHOLE
           design through one axis (Story 12.6): this rect is the mirror of
           the physical extent, so the body's screen-left edge sits at
           2*axis - (originX + width - 1 + right) here. -->
      <rect
        v-for="(b, i) in boards"
        :key="`body${i}`"
        class="board-body"
        :class="{ 'bb-body': !!getBoardTemplate(b.template) }"
        :x="
          mirror
            ? 2 * mirrorAxis - b.originX - b.width + 1 - b.border.right
            : b.originX - b.border.left
        "
        :y="b.originY - b.border.top"
        :width="b.width - 1 + b.border.left + b.border.right"
        :height="b.height - 1 + b.border.top + b.border.bottom"
        rx="0.8"
      />
      <!-- Multi-board designs: each board's name off its top corner —
           top-left on the top pane, top-right on the mirrored bottom pane.
           An annotation only; renaming lives in the board menu. -->
      <text
        v-for="bl in boardLabels"
        :key="`bn${bl.i}`"
        :x="bl.x"
        :y="bl.y"
        :text-anchor="bl.anchor"
        class="board-name"
      >{{ bl.text }}</text>
      <!-- Story 12.8: the breadboard's markings, drawn under the pads — the
           centre channel groove and the power-bus rail lines, one set per
           breadboard board. A perfboard (no template) draws neither. -->
      <template v-for="d in bbDecor" :key="d.key">
        <rect
          class="bb-channel"
          :x="d.channel.x"
          :y="d.channel.y"
          :width="d.channel.w"
          :height="d.channel.h"
          rx="0.3"
        />
        <line
          v-for="(bus, bi) in d.buses"
          :key="`bus${bi}`"
          :x1="bus.x1"
          :x2="bus.x2"
          :y1="bus.y"
          :y2="bus.y"
          class="bb-bus"
          :class="bus.color === 'red' ? 'bb-bus-red' : 'bb-bus-blue'"
        />
      </template>
      <!-- Story 12.5: the pad marks, drawn as two independent pieces. The
           golden ring follows this side's pad setting — hollow when the holes
           are on (the dark dot fills the centre), solid copper when they are
           off (a filled-in pad). The black drill hole follows each board's
           "render holes" toggle, at HOLE_RADIUS (60% of the pad). Pins,
           parts, wires and labels draw regardless. Story 12.6: the lists
           span every board of the design. -->
      <circle
        v-for="pad in padRings"
        :key="`p${pad.x}-${pad.y}`"
        :cx="pad.x"
        :cy="pad.y"
        :r="PAD_RING_RADIUS"
        :stroke-width="PAD_RING_STROKE"
        :class="pad.holes ? 'pad-ring' : 'pad-solid'"
      />
      <circle
        v-for="pad in padHoles"
        :key="`h${pad.x}-${pad.y}`"
        :cx="pad.x"
        :cy="pad.y"
        :r="HOLE_RADIUS"
        class="pad-hole"
      />

      <!-- wires: solid on their own side, faded see-through on the other -->
      <polyline
        v-for="w in drawnWires"
        :key="w.id"
        :points="w.points"
        :stroke="w.stroke"
        :stroke-width="w.width"
        class="wire"
        :class="{ see: w.seeThrough }"
      />

      <!-- Epic 8: an invisible, wider strip rides on top of every wire so the
           thin strokes stay easy to hover and click — a near miss used to fall
           through to the board and start an unrelated wire instead of
           tapping into this one. -->
      <polyline
        v-for="w in drawnWires"
        :key="`hit-${w.id}`"
        :points="w.points"
        :stroke-width="w.hitWidth"
        class="wire-hit"
        :class="{ see: w.seeThrough }"
        @mouseenter="hoverWire(w.id)"
        @mouseleave="hoverWire(null)"
        @mousedown="onWireMouseDown(w.id, $event)"
      />

      <!-- Story 6.5: a connected wire end puts a single pin on its pad,
           normal pin colour, full colour on both panes. Via (right-click)
           corners draw nothing. -->
      <circle
        v-for="m in jointPins"
        :key="`j${m.key}`"
        :cx="m.x"
        :cy="m.y"
        r="0.26"
        class="pin"
        @mouseenter="hoverPad(m.key)"
        @mouseleave="hoverPad(null)"
      />

      <!-- Story 8.8: grab nodes on pin-less corners (select mode) — drag
           to re-route the wire, click without dragging to pin it. -->
      <circle
        v-for="n in grabNodes"
        :key="`g${n.key}`"
        :cx="n.x"
        :cy="n.y"
        r="0.2"
        class="grab-node"
        @mousedown="onNodeMouseDown(n.wireId, n.kind, $event)"
      />

      <!-- Story 7.1: hovering a wire or pin lights up its whole net -->
      <g v-if="netHi" class="net-hi">
        <polyline
          v-for="w in netHi.wires"
          :key="`hw${w.id}`"
          :points="w.points"
          :stroke-width="w.width + 0.2"
          class="net-wire"
        />
        <circle
          v-for="p in netHi.pads"
          :key="`hp${p.x}-${p.y}`"
          :cx="p.x"
          :cy="p.y"
          r="0.45"
          class="net-pad"
          :class="{ via: p.via }"
        />
        <circle
          v-for="p in netHi.pins"
          :key="`hn${p.x}-${p.y}`"
          :cx="p.x"
          :cy="p.y"
          r="0.4"
          class="net-pin"
        />
      </g>

      <!-- Epic 8: single-segment highlight (one wire + its endpoint pads) -->
      <g v-if="segHi" class="net-hi">
        <polyline
          :points="segHi.wire.points"
          :stroke-width="segHi.wire.width + 0.2"
          class="net-wire"
        />
        <circle
          v-for="p in segHi.pads"
          :key="`sp${p.x}-${p.y}`"
          :cx="p.x"
          :cy="p.y"
          r="0.45"
          class="net-pad"
          :class="{ via: p.via }"
        />
      </g>

      <!-- Epic 8: a pinned component keeps its pins ringed -->
      <g v-if="pinnedCompPins" class="net-hi">
        <circle
          v-for="(p, i) in pinnedCompPins"
          :key="`pc${p.x}-${p.y}-${i}`"
          :cx="p.x"
          :cy="p.y"
          r="0.4"
          class="net-pin"
        />
      </g>

      <!-- rubber-band preview while drawing a wire -->
      <g v-if="previewDrawn" class="wire-preview">
        <polyline :points="previewDrawn.points" />
        <circle :cx="previewDrawn.anchorX" :cy="previewDrawn.anchorY" r="0.34" class="anchor" />
      </g>

      <!-- placed components: see-through first, then this side -->
      <g
        v-for="d in drawn"
        :key="d.id"
        class="comp"
        :class="{ see: d.seeThrough }"
        @mousedown="onCompMouseDown(d.id, $event)"
      >
        <polygon :points="d.outline" class="outline" />
        <circle
          v-for="(pin, i) in d.pins"
          :key="i"
          :cx="pin.x"
          :cy="pin.y"
          r="0.26"
          class="pin"
          @mouseenter="hoverPad(pin.pad)"
          @mouseleave="hoverPad(null)"
        />
        <!-- Pin labels (settings checkboxes): the number, and the pin name
             beside it when the pin carries one. Placement comes from the
             part's anchor + direction settings (Story 10.7). -->
        <template v-for="(pin, i) in d.pins" :key="`n${i}`">
          <text
            v-if="ui.labels.pinNumbers || ui.labels.pinNames"
            :x="pin.x + d.pinLabel.dx"
            :y="pin.y + d.pinLabel.dy"
            :transform="
              d.pinLabel.rotation
                ? `rotate(${d.pinLabel.rotation} ${pin.x + d.pinLabel.dx} ${pin.y + d.pinLabel.dy})`
                : undefined
            "
            :text-anchor="d.pinLabel.textAnchor"
            class="pin-num"
          >
            {{ pinText(pin) }}
          </text>
        </template>
        <!-- Story 5.4: the instance ref above the body; the part name below
             it (both toggleable from the settings checkboxes). -->
        <text v-if="ui.labels.refs" :x="d.labelX" :y="d.labelY" class="comp-label">{{ d.label }}</text>
        <text v-if="ui.labels.partNames" :x="d.partNameX" :y="d.partNameY" class="part-name">
          {{ d.partName }}
        </text>
      </g>

      <!-- pending component ghost following the cursor -->
      <g v-if="ghostDrawn" class="ghost">
        <polygon :points="ghostDrawn.outline" class="outline" />
        <circle
          v-for="(pin, i) in ghostDrawn.pins"
          :key="i"
          :cx="pin.x"
          :cy="pin.y"
          r="0.26"
          class="pin"
        />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.side {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.side-label {
  padding: 4px 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
  user-select: none;
}

.side-svg {
  flex: 1;
  width: 100%;
  min-height: 0;
  display: block;
}

.board-body {
  fill: #23402f;
  stroke: rgba(255, 255, 255, 0.18);
  stroke-width: 0.15;
}

/* Story 12.8: a breadboard template swaps the perfboard green for the pale
   beige of a real solderless board (a recorded colour decision — Story 3.6
   governs the perfboard green, this is the breadboard body). */
.bb-body {
  fill: #d6d2c4;
  stroke: rgba(0, 0, 0, 0.3);
}

/* Story 12.8: the centre channel — the groove a DIP straddles, drawn as a
   darker band across the empty rows between the two tie banks. */
.bb-channel {
  fill: #b3ac99;
  stroke: none;
}

/* Story 12.8: the power-bus rail lines — red for +, blue for -, one per rail
   row, running the board's length under the bus holes. */
.bb-bus {
  stroke-width: 0.14;
}
.bb-bus-red {
  stroke: #c23b2e;
}
.bb-bus-blue {
  stroke: #2f5fc2;
}

/* Story 12.5: the golden pad ring with the holes on — a hollow copper ring;
   the dark drill hole is a separate, smaller circle drawn on top (pad-hole).
   The radius and stroke width are bound from the script (PAD_RING_RADIUS /
   PAD_RING_STROKE) so the ring's inner edge meets the hole exactly; the width
   is deliberately NOT set here, or CSS would override the bound value. */
.pad-ring {
  fill: none;
  stroke: #b87333;
}

/* Story 12.5: the golden pad with the hole switched off — the same footprint
   as the ring but filled in with copper: a solid golden pad, no black dot.
   Radius/stroke width bound from the script, as above. */
.pad-solid {
  fill: #b87333;
  stroke: #b87333;
}

/* Story 12.5: the black drill hole — its own circle at HOLE_RADIUS (60% of
   the pad), drawn over the ring centre or alone on a padless side. */
.pad-hole {
  fill: #101410;
  stroke: none;
}

/* Wires (Epic 6): stroke colour/width come from the wire itself; the
   see-through side fades, mirroring the component see-through rule.
   Wires are edges only — fill must be none, otherwise L-shaped Manhattan
   polylines would render with a filled triangle. */
.wire {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.wire.see {
  opacity: 0.35;
}

/* Epic 8: the invisible click/hover strip. `pointer-events: stroke` makes it
   respond regardless of paint, so a transparent stroke is enough — and the
   round caps/joins keep the strip continuous around Manhattan corners. */
.wire-hit {
  fill: none;
  stroke: transparent;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: stroke;
}

/* Story 8.9: the other side's wires are ghosts for the mouse too — the
   faded stroke AND its click strip both pass through, so a see-through
   wire never blocks a near-side wire underneath it. Visuals unchanged. */
.wire.see,
.wire-hit.see {
  pointer-events: none;
}

.wire-preview polyline {
  fill: none;
  stroke: rgba(255, 255, 255, 0.75);
  stroke-width: 0.1;
  stroke-dasharray: 0.45 0.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.wire-preview .anchor {
  fill: none;
  stroke: rgba(255, 255, 255, 0.85);
  stroke-width: 0.12;
}



.outline {
  fill: rgba(140, 170, 255, 0.1);
  stroke: rgba(170, 195, 255, 0.85);
  stroke-width: 0.12;
}

.pin {
  fill: #f2d374;
  stroke: rgba(0, 0, 0, 0.5);
  stroke-width: 0.06;
}

/* Story 8.8: grab node on a pin-less corner — a hollow ring that stands out
   against wires and pads; draggable (Story 8.8). */
.grab-node {
  fill: #16161c;
  stroke: #fff;
  stroke-width: 0.09;
  cursor: grab;
}

.grab-node:hover {
  fill: #fff;
}

/* Story 7.1: net highlight overlay — never intercepts the mouse. */
.net-hi {
  pointer-events: none;
}

.net-wire {
  fill: none;
  stroke: rgba(255, 255, 255, 0.5);
  stroke-linecap: round;
  stroke-linejoin: round;
}

.net-pad,
.net-pin {
  fill: none;
  stroke: rgba(255, 255, 255, 0.9);
  stroke-width: 0.1;
}

/* A net's via tip is part of the wire's path but not soldered: dashed. */
.net-pad.via {
  stroke: rgba(255, 255, 255, 0.5);
  stroke-dasharray: 0.22 0.16;
}

/* See-through footprints: pins (and their labels) stay full-colour so
   they read as coming through the board; outline and labels fade. */
.comp.see .outline,
.comp.see .comp-label,
.comp.see .part-name {
  opacity: 0.35;
}

/* Story 8.9: …and the other side's package body and labels are ghosts for
   the mouse: clicks fall through to whatever is beneath (a near-side wire,
   the board). The pins stay grabbable — dragging a see-through package's
   pin still moves that package. */
.comp.see .outline,
.comp.see text {
  pointer-events: none;
}

.comp-label {
  fill: rgba(255, 255, 255, 0.8);
  font-size: 1px;
  text-anchor: middle;
  user-select: none;
}

/* The board name off the top corner (multi-board designs) — same size as
   the component ref labels; the anchor is set per element (start/end). */
.board-name {
  fill: rgba(255, 255, 255, 0.75);
  font-size: 1px;
  user-select: none;
}

/* The part name along the bottom edge — a touch smaller than the ref
   label so the designator stays the primary identifier. */
.part-name {
  fill: rgba(255, 255, 255, 0.6);
  font-size: 0.9px;
  text-anchor: middle;
  user-select: none;
}

.pin-num {
  fill: rgba(255, 255, 255, 0.85);
  font-size: 0.7px;
  text-anchor: start;
  user-select: none;
}

.ghost {
  opacity: 0.7;
}

.ghost .outline {
  stroke-dasharray: 0.5 0.3;
}
</style>