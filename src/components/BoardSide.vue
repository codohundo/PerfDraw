<script setup lang="ts">
import { computed } from 'vue'
import {
  lowestPinOffset,
  placedGeometry,
  type PlacedComponent,
  type Rotation,
} from '../stores/board'
import { wireColorHex, WIRE_SIZES, type Wire } from '../model/wire'
import { useLibraryStore } from '../stores/library'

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
  wirePreview: { x1: number; y1: number; x2: number; y2: number } | null
}>()

const library = useLibraryStore()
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
  pins: Array<{ x: number; y: number; number: number }>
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
      pins: geo.pins.map((p) => ({ x: screenX(p.x), y: p.y, number: p.number })),
      outline: geo.outline.map((p) => `${screenX(p.x)},${p.y}`).join(' '),
      label: comp.name,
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
  x1: number
  y1: number
  x2: number
  y2: number
  stroke: string
  width: number
  seeThrough: boolean
}

const drawnWires = computed<DrawnWire[]>(() =>
  props.wires.map((w) => ({
    id: w.id,
    x1: screenX(w.x1),
    y1: w.y1,
    x2: screenX(w.x2),
    y2: w.y2,
    stroke: wireColorHex(w.color),
    width: WIRE_SIZES[w.size],
    seeThrough: w.side !== mySide,
  })),
)

const previewDrawn = computed(() => {
  const p = props.wirePreview
  if (!p) return null
  return {
    x1: screenX(p.x1),
    y1: p.y1,
    x2: screenX(p.x2),
    y2: p.y2,
    anchorX: screenX(p.x1),
    anchorY: p.y1,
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
      <line
        v-for="w in drawnWires"
        :key="w.id"
        :x1="w.x1"
        :y1="w.y1"
        :x2="w.x2"
        :y2="w.y2"
        :stroke="w.stroke"
        :stroke-width="w.width"
        class="wire"
        :class="{ see: w.seeThrough }"
      />

      <!-- rubber-band preview while drawing a wire -->
      <g v-if="previewDrawn" class="wire-preview">
        <line
          :x1="previewDrawn.x1"
          :y1="previewDrawn.y1"
          :x2="previewDrawn.x2"
          :y2="previewDrawn.y2"
        />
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
   see-through side fades, mirroring the component see-through rule. */
.wire {
  stroke-linecap: round;
}

.wire.see {
  opacity: 0.35;
}

.wire-preview line {
  stroke: rgba(255, 255, 255, 0.75);
  stroke-width: 0.1;
  stroke-dasharray: 0.45 0.3;
  stroke-linecap: round;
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