<script setup lang="ts">
import { computed } from 'vue'
import {
  lowestPinOffset,
  placedGeometry,
  type PlacedComponent,
  type Rotation,
} from '../stores/board'
import {
  wireColorHex,
  wirePath,
  WIRE_SIZES,
  type ManhattanBend,
  type Wire,
  type WireRouting,
} from '../model/wire'
import { computeNets, netKey, type Net, type NetPin } from '../model/nets'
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
  width: number
  height: number
  originX: number
  originY: number
  mirror: boolean
  viewBox: string
  label: string
  components: PlacedComponent[]
  ghost: { x: number; y: number } | null
  ghostRotation: Rotation
  wires: Wire[]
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

const library = useLibraryStore()
const ui = useUiStore()
const mySide = props.mirror ? 'bottom' : 'top'

const pads = computed(() => {
  const list: Array<{ x: number; y: number }> = []
  for (let y = props.originY; y < props.originY + props.height; y++) {
    for (let x = props.originX; x < props.originX + props.width; x++) {
      list.push({ x: screenX(x), y })
    }
  }
  return list
})

/**
 * Physical x → this pane's display x. The bottom pane mirrors around the
 * board's horizontal centre (the far pad, not coordinate zero).
 */
function screenX(x: number): number {
  return props.mirror ? props.originX + props.width - 1 - x : x
}

interface DrawnComponent {
  id: string
  seeThrough: boolean
  pins: Array<{ x: number; y: number; number: number; pad: string }>
  outline: string
  label: string
  labelX: number
  labelY: number
}

const drawn = computed<DrawnComponent[]>(() => {
  const out: DrawnComponent[] = []
  for (const placed of props.components) {
    // Look up the full library entry (not just visible ones) so layouts
    // keep working when a part is tombstoned (Story 4.6).
    const comp = library.components.find((c) => c.guid === placed.guid)
    if (!comp) continue
    const geo = placedGeometry(comp, placed)
    out.push({
      id: placed.id,
      seeThrough: placed.side !== mySide,
      pins: geo.pins.map((p) => ({
        x: screenX(p.x),
        y: p.y,
        number: p.number,
        pad: `${p.x},${p.y}`,
      })),
      outline: geo.outline.map((p) => `${screenX(p.x)},${p.y}`).join(' '),
      // Story 5.4: the instance's reference designator (U0, R1, …); older
      // instances saved before designators existed fall back to the name.
      label: placed.ref || comp.name,
      labelX: screenX(placed.x),
      labelY: placed.y - 0.7,
    })
  }
  // See-through footprints first, solid ones on top.
  out.sort((a, b) => Number(a.seeThrough) - Number(b.seeThrough))
  return out
})

const ghostDrawn = computed(() => {
  const comp = library.pendingComponent
  if (!props.ghost || !comp) return null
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
  seeThrough: boolean
}

/** Physical path points → this pane's display coordinates. */
function pathPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  routing: WireRouting,
  bend: ManhattanBend | undefined,
): string {
  return wirePath(x1, y1, x2, y2, routing, bend)
    .map((p) => `${screenX(p.x)},${p.y}`)
    .join(' ')
}

const drawnWires = computed<DrawnWire[]>(() =>
  props.wires.map((w) => ({
    id: w.id,
    points: pathPoints(w.x1, w.y1, w.x2, w.y2, w.routing, w.bend),
    stroke: wireColorHex(w.color),
    width: WIRE_SIZES[w.size],
    seeThrough: w.side !== mySide,
  })),
)

const previewDrawn = computed(() => {
  const p = props.wirePreview
  if (!p) return null
  return {
    points: pathPoints(p.x1, p.y1, p.x2, p.y2, p.routing, p.bend),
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
 */
const jointPins = computed<JointPin[]>(() => {
  const joints = new Map<string, JointPin>()
  for (const w of props.wires) {
    const ends: Array<[number, number, boolean | undefined]> = [
      [w.x1, w.y1, w.via1],
      [w.x2, w.y2, w.via2],
    ]
    for (const [x, y, via] of ends) {
      if (via) continue
      const key = `${x},${y}`
      if (!joints.has(key)) joints.set(key, { key, x: screenX(x), y })
    }
  }
  return [...joints.values()]
})

// --- Epic 7.1: net tracking + hover highlight ---

/** Physical pins of every placed component (nets are physical, both sides). */
const physicalPins = computed<NetPin[]>(() => {
  const out: NetPin[] = []
  for (const placed of props.components) {
    const comp = library.components.find((c) => c.guid === placed.guid)
    if (!comp) continue
    for (const p of placedGeometry(comp, placed).pins) {
      out.push({ x: p.x, y: p.y, componentId: placed.id, pinNumber: p.number })
    }
  }
  return out
})

const nets = computed(() => computeNets(props.wires, physicalPins.value))

const netOfWire = computed(() => {
  const m = new Map<string, Net>()
  for (const n of nets.value) for (const id of n.wireIds) m.set(id, n)
  return m
})

// Hovering a wire or a pin lights up the whole net it belongs to; the key
// is shared through the ui store, so the other pane and the net list panel
// highlight together (Story 7.3 two-way sync).
function hoverWire(id: string | null): void {
  const net = id ? netOfWire.value.get(id) ?? null : null
  ui.setHoverNetKey(net ? netKey(net) : null)
}

function hoverPad(pad: string | null): void {
  const net = pad
    ? nets.value.find(
          (n) =>
            n.pins.some((p) => `${p.x},${p.y}` === pad) ||
            n.pads.some((p) => !p.via && `${p.x},${p.y}` === pad),
        ) ?? null
    : null
  ui.setHoverNetKey(net ? netKey(net) : null)
}

/** Screen-coordinate highlight bundle for the highlighted net. */
const netHi = computed(() => {
  if (!props.highlightKey) return null
  const n = nets.value.find((net) => netKey(net) === props.highlightKey)
  if (!n) return null
  return {
    wires: drawnWires.value.filter((w) => n.wireIds.includes(w.id)),
    pads: n.pads.map((p) => ({ x: screenX(p.x), y: p.y, via: p.via })),
    pins: n.pins.map((p) => ({ x: screenX(p.x), y: p.y })),
  }
})
</script>

<template>
  <div class="side">
    <div class="side-label">{{ label }}</div>
    <svg class="side-svg" :viewBox="viewBox" preserveAspectRatio="xMidYMid meet">
      <!-- board body, slightly larger than the pad array -->
      <rect
        class="board-body"
        :x="originX - 1.5"
        :y="originY - 1.5"
        :width="width + 3"
        :height="height + 3"
        rx="0.8"
      />
      <circle v-for="pad in pads" :key="`${pad.x}-${pad.y}`" :cx="pad.x" :cy="pad.y" r="0.3" class="pad" />

      <!-- wires: solid on their own side, faded see-through on the other -->
      <polyline
        v-for="w in drawnWires"
        :key="w.id"
        :points="w.points"
        :stroke="w.stroke"
        :stroke-width="w.width"
        class="wire"
        :class="{ see: w.seeThrough }"
        @mouseenter="hoverWire(w.id)"
        @mouseleave="hoverWire(null)"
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

      <!-- rubber-band preview while drawing a wire -->
      <g v-if="previewDrawn" class="wire-preview">
        <polyline :points="previewDrawn.points" />
        <circle :cx="previewDrawn.anchorX" :cy="previewDrawn.anchorY" r="0.34" class="anchor" />
      </g>

      <!-- placed components: see-through first, then this side -->
      <g v-for="d in drawn" :key="d.id" class="comp" :class="{ see: d.seeThrough }">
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
        <text
          v-for="(pin, i) in d.pins"
          :key="`n${i}`"
          :x="pin.x + 0.35"
          :y="pin.y + 0.22"
          class="pin-num"
        >
          {{ pin.number }}
        </text>
        <text :x="d.labelX" :y="d.labelY" class="comp-label">{{ d.label }}</text>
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

.pad {
  fill: #101410;
  stroke: #b87333;
  stroke-width: 0.12;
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

/* See-through footprints: pins (and their numbers) stay full-colour so
   they read as coming through the board; outline and label fade. */
.comp.see .outline,
.comp.see .comp-label {
  opacity: 0.35;
}

.comp-label {
  fill: rgba(255, 255, 255, 0.8);
  font-size: 1px;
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