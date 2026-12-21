<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import BoardSide from './BoardSide.vue'
import { useLibraryStore } from '../stores/library'
import {
  createDefaultBoard,
  fitPlacement,
  lowestPinOffset,
  type PlacedComponent,
  type Rotation,
} from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'
import { useUiStore } from '../stores/ui'
import { DEFAULT_WIRE_BEND, type ManhattanBend } from '../model/wire'
import type { Net } from '../model/nets'

/**
 * Dual-side board view (Story 3.1): top side left, bottom side right.
 * Both panes share one physical viewport (Story 3.5): the bottom side is the
 * mirror of the top, so panning one pane drags the other the opposite way on
 * screen while staying on the same physical part of the board. Wheel zooms
 * both (Story 3.4).
 */

interface View {
  cx: number // physical board x at viewport center
  cy: number
  zoom: number
}

const workspace = useWorkspaceStore()
const library = useLibraryStore()
const ui = useUiStore()
const board = computed(() => workspace.activeDesign?.board ?? createDefaultBoard())
const wires = computed(() => workspace.activeDesign?.wires ?? [])

// Story 7.1: the hovered net, shared by both panes so the highlight shows
// on the top AND the bottom side at once.
const hoverNet = ref<Net | null>(null)

// View state per design so switching tabs keeps each design's framing.
const views = reactive<Record<number, View>>({})

function ensureView(): View {
  const id = workspace.activeId ?? -1
  if (!views[id]) {
    // Slightly under 1 so the board body has a margin inside the pane.
    views[id] = {
      cx: board.value.originX + board.value.width / 2,
      cy: board.value.originY + board.value.height / 2,
      zoom: 0.9,
    }
  }
  return views[id]
}

const view = computed<View>(ensureView)
watch(() => workspace.activeId, ensureView)
// Nets belong to a design; drop any highlight when switching tabs.
watch(
  () => workspace.activeId,
  () => {
    hoverNet.value = null
  },
)

// Pane pixel sizes, measured for px<->board-unit conversion.
const topPaneEl = ref<HTMLDivElement | null>(null)
const bottomPaneEl = ref<HTMLDivElement | null>(null)
const sizes = reactive({ top: { w: 800, h: 600 }, bottom: { w: 800, h: 600 } })

function measure(): void {
  for (const [side, el] of [
    ['top', topPaneEl.value],
    ['bottom', bottomPaneEl.value],
  ] as const) {
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) sizes[side] = { w: r.width, h: r.height }
    }
  }
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('keydown', onEscape)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('keydown', onEscape)
})

const MIN_ZOOM = 0.3
const MAX_ZOOM = 40

function unitsPerPixel(side: 'top' | 'bottom'): number {
  return board.value.width / view.value.zoom / sizes[side].w
}

function viewBoxFor(side: 'top' | 'bottom'): string {
  const vw = board.value.width / view.value.zoom
  const size = sizes[side]
  const vh = (vw * size.h) / size.w
  const v = view.value
  const vx =
    side === 'top'
      ? v.cx - vw / 2
      : board.value.originX + board.value.width - 1 - v.cx - vw / 2
  const vy = v.cy - vh / 2
  return `${vx} ${vy} ${vw} ${vh}`
}

function clampView(): void {
  const v = view.value
  v.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom))
  v.cx = Math.min(
    board.value.originX + board.value.width + 10,
    Math.max(board.value.originX - 10, v.cx),
  )
  v.cy = Math.min(
    board.value.originY + board.value.height + 10,
    Math.max(board.value.originY - 10, v.cy),
  )
}

// --- Epic 5: pending-component ghost and placement (Stories 5.1/5.3) ---

interface GhostSpot {
  x: number
  y: number
}

const ghost = reactive<{ top: GhostSpot | null; bottom: GhostSpot | null }>({
  top: null,
  bottom: null,
})

// Quarter-turns applied by Shift+wheel while a component is on the cursor
// (plain wheel always zooms).
const ghostRot = ref<Rotation>(0)
watch(
  () => library.pendingGuid,
  () => {
    ghostRot.value = 0
  },
)

/**
 * Screen point → snapped physical pad coordinates, per pane. Uses the SVG's
 * own screen transform so the snap box is centred exactly on the drawn pads,
 * regardless of the pane label above the SVG or viewBox letterboxing (the
 * old manual px→unit math measured from the pane top and drifted vertically).
 */
function pointFromEvent(
  side: 'top' | 'bottom',
  event: MouseEvent,
): GhostSpot {
  const el = side === 'top' ? topPaneEl.value : bottomPaneEl.value
  const svg = el?.querySelector<SVGSVGElement>('svg')
  const ctm = svg?.getScreenCTM()
  if (!el || !svg || !ctm) return { x: 0, y: 0 }
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
  // The bottom pane's viewBox is in mirrored display coordinates; undo that.
  const physX =
    side === 'bottom'
      ? board.value.originX + board.value.width - 1 - p.x
      : p.x
  return { x: Math.round(physX), y: Math.round(p.y) }
}

function onPaneMove(side: 'top' | 'bottom', event: MouseEvent): void {
  if (library.pendingComponent) {
    ghost[side] = pointFromEvent(side, event)
    ghost[side === 'top' ? 'bottom' : 'top'] = null
    return
  }
  if (wireFrom.value) wireCursor.value = pointFromEvent(side, event)
}

function onPaneLeave(side: 'top' | 'bottom'): void {
  ghost[side] = null
}

/** Story 5.1/5.3: click places the pending component on this side. */
function placeAt(side: 'top' | 'bottom', event: MouseEvent): void {
  const comp = library.pendingComponent
  const design = workspace.activeDesign
  if (!comp || !design) return
  // The ghost normally tracks the cursor; fall back to the click point so
  // placement never depends on a mousemove having happened.
  const spot = ghost[side] ?? pointFromEvent(side, event)
  // The lowest-numbered pin lands on the clicked pad (Story 5.3 tweak).
  const off = lowestPinOffset(comp, ghostRot.value)
  const placed: PlacedComponent = {
    id: crypto.randomUUID(),
    guid: comp.guid,
    side,
    x: spot.x - off.x,
    y: spot.y - off.y,
    rotation: ghostRot.value,
  }
  // Story 3.3: keep it on the board, growing the board if needed.
  fitPlacement(design.board, placed, comp)
  design.board.components.push(placed)
  // Placement is sticky: the component stays on the cursor so the user can
  // place copies until they pick another component or press Escape (which
  // returns to wire mode). Rotation is kept too, for repeated same-orientation
  // placement.
}

function onEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && library.pendingComponent) {
    library.setPending(null)
    ghost.top = null
    ghost.bottom = null
  }
  if (event.key === 'Escape' && wireFrom.value) cancelWire()
}

// --- Epic 6: drawing wires (Stories 6.1/6.4) ---

interface WireDraft {
  side: 'top' | 'bottom'
  x: number
  y: number
}

// The wire's side is fixed when it starts (Story 6.4); later clicks may
// land on either pane since both show the same physical board.
const wireFrom = ref<WireDraft | null>(null)
const wireCursor = ref<GhostSpot | null>(null)

// Which leg of a Manhattan wire comes first; toggled with Shift+wheel while
// drawing (Story 6.2). Each drawn segment stores the bend it was drawn with.
const manhattanBend = ref<ManhattanBend>(DEFAULT_WIRE_BEND)

// Story 6.6: true while the current chain's start point is a free bend point
// (a right-clicked via), so the next segment must also mark that endpoint as
// a via — otherwise the pad would draw a connection ring it shouldn't have.
const chainStartVia = ref(false)

const wirePreview = computed(() => {
  const from = wireFrom.value
  const to = wireCursor.value
  if (!from || !to) return null
  // The preview shows the routing style the new wire will use (Story 6.2).
  return {
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
    routing: ui.wireRouting,
    bend: manhattanBend.value,
  }
})

/**
 * End the current wire chain. Segments already clicked are committed wires
 * and stay drawn; only the rubber-band segment in progress is dropped.
 */
function cancelWire(): void {
  wireFrom.value = null
  wireCursor.value = null
  manhattanBend.value = DEFAULT_WIRE_BEND
  chainStartVia.value = false
}

// Picking a component to place cancels any half-drawn wire so the next
// click places the part instead of finishing the wire.
watch(
  () => library.pendingGuid,
  (guid) => {
    if (guid) cancelWire()
  },
)

/**
 * Commit the segment from the wire's start to `to`, then chain: the next
 * segment starts right here, so a run of clicks draws a connected polyline.
 * Escape ends the chain and the already-drawn segments stay. `via` marks the
 * landing point as a free bend point (Story 6.6) instead of a connection.
 */
function commitSegment(to: GhostSpot, via: boolean): void {
  const from = wireFrom.value
  if (!from) return
  workspace.activeDesign?.wires.push({
    id: crypto.randomUUID(),
    side: from.side,
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
    // Stories 6.2/6.3: new wires pick up the wire tool defaults.
    color: ui.wireColor,
    size: ui.wireSize,
    routing: ui.wireRouting,
    ...(manhattanBend.value === 'vh' ? { bend: 'vh' as const } : {}),
    // The start of this segment is a connection unless the chain began
    // (or last landed) on a free bend point.
    ...(chainStartVia.value ? { via1: true } : {}),
    ...(via ? { via2: true } : {}),
  })
  wireFrom.value = { side: from.side, x: to.x, y: to.y }
  wireCursor.value = to
  chainStartVia.value = via
}

function wireClick(side: 'top' | 'bottom', event: MouseEvent): void {
  const spot = wireCursor.value ?? pointFromEvent(side, event)
  const from = wireFrom.value
  if (!from) {
    wireFrom.value = { side, x: spot.x, y: spot.y }
    wireCursor.value = spot
    chainStartVia.value = false // a left click always connects
    return
  }
  if (spot.x === from.x && spot.y === from.y) {
    cancelWire() // clicking the segment's start point cancels the segment
    return
  }
  commitSegment(spot, false)
}

/**
 * Story 6.6: a right click (without dragging) while drawing commits the
 * current segment onto the pad under the cursor as a free bend point — the
 * wire routes around that pad without implying a connection — and continues
 * the chain from it.
 */
function wireViaClick(side: 'top' | 'bottom', event: MouseEvent): void {
  const from = wireFrom.value
  if (!from) return
  const spot = pointFromEvent(side, event)
  if (spot.x === from.x && spot.y === from.y) return
  commitSegment(spot, true)
}

// --- Story 3.4: wheel zoom, anchored at the cursor ---
function onWheel(side: 'top' | 'bottom', event: WheelEvent): void {
  const el = side === 'top' ? topPaneEl.value : bottomPaneEl.value
  if (!el) return

  // Story 5.3: Shift+wheel rotates the ghost component. Plain wheel is
  // always zoom, even while a component is on the cursor.
  if (library.pendingComponent && event.shiftKey) {
    ghostRot.value = (((ghostRot.value + (event.deltaY < 0 ? 1 : 3)) % 4) as Rotation)
    return
  }
  // Story 6.2: while drawing, Shift+wheel flips which leg of the Manhattan
  // wire comes first (horizontal-first vs vertical-first).
  if (wireFrom.value && event.shiftKey) {
    manhattanBend.value = manhattanBend.value === 'hv' ? 'vh' : 'hv'
    return
  }
  const rect = el.getBoundingClientRect()
  const px = event.clientX - rect.left
  const py = event.clientY - rect.top
  const ux = unitsPerPixel(side)

  // Physical board point under the cursor before zooming.
  const mirrorX = (physical: number): number =>
    board.value.originX + board.value.width - 1 - physical
  const vx =
    side === 'top'
      ? view.value.cx - (board.value.width / view.value.zoom) / 2
      : mirrorX(view.value.cx) - (board.value.width / view.value.zoom) / 2
  const vy =
    view.value.cy - ((board.value.width / view.value.zoom) * sizes[side].h) / sizes[side].w / 2
  let physX = vx + px * ux
  const physY = vy + py * ux
  if (side === 'bottom') physX = mirrorX(physX)

  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  view.value.zoom *= factor
  clampView()

  // Keep that physical point under the cursor after zooming.
  const uxNew = unitsPerPixel(side)
  const vwNew = board.value.width / view.value.zoom
  const vhNew = (vwNew * sizes[side].h) / sizes[side].w
  const vxNew =
    side === 'top' ? physX - px * uxNew : mirrorX(physX) - px * uxNew
  const vyNew = physY - py * uxNew
  view.value.cx =
    side === 'top' ? vxNew + vwNew / 2 : mirrorX(vxNew + vwNew / 2)
  view.value.cy = vyNew + vhNew / 2
  clampView()
}

// --- Story 3.5: right-drag pan, mirrored between the panes ---
let drag: {
  side: 'top' | 'bottom'
  x: number
  y: number
  moved: number // total travel, so a still right-click is not a pan
} | null = null

// Right presses that travel less than this are right-clicks (Story 6.6),
// not pans.
const RIGHT_CLICK_SLOP_PX = 4

function onMouseDown(side: 'top' | 'bottom', event: MouseEvent): void {
  if (event.button === 0 && library.pendingComponent) {
    placeAt(side, event)
    return
  }
  if (event.button === 0) {
    // Story 6.1: plain left clicks draw wires between perf points/pins.
    wireClick(side, event)
    return
  }
  if (event.button !== 2) return
  event.preventDefault()
  drag = { side, x: event.clientX, y: event.clientY, moved: 0 }
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
}

function onMouseMove(event: MouseEvent): void {
  if (!drag) return
  const ux = unitsPerPixel(drag.side)
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  drag.x = event.clientX
  drag.y = event.clientY
  drag.moved += Math.abs(dx) + Math.abs(dy)
  if (drag.side === 'top') {
    view.value.cx -= dx * ux
  } else {
    // Mirrored side: dragging right moves the physical center the other way,
    // which makes the bottom pane appear to move opposite to the top pane.
    view.value.cx += dx * ux
  }
  view.value.cy -= dy * ux
  clampView()
}

function onMouseUp(event: MouseEvent): void {
  const finished = drag
  drag = null
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
  // Story 6.6: a right press that never travelled is a right-click — while
  // drawing, that places a free bend point instead of a connection.
  if (event.button === 2 && finished && finished.moved < RIGHT_CLICK_SLOP_PX) {
    wireViaClick(finished.side, event)
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
})
</script>

<template>
  <div class="board-workspace" @contextmenu.prevent>
    <div
      ref="topPaneEl"
      class="pane"
      :class="{ placing: library.pendingComponent, wiring: wireFrom !== null }"
      @wheel.prevent="onWheel('top', $event)"
      @mousedown="onMouseDown('top', $event)"
      @mousemove="onPaneMove('top', $event)"
      @mouseleave="onPaneLeave('top')"
    >
      <BoardSide
        :width="board.width"
        :height="board.height"
        :origin-x="board.originX"
        :origin-y="board.originY"
        :mirror="false"
        :view-box="viewBoxFor('top')"
        label="Top side"
        :components="board.components"
        :ghost="ghost.top"
        :ghost-rotation="ghostRot"
        :wires="wires"
        :wire-preview="wirePreview"
        :highlight="hoverNet"
        @hover="hoverNet = $event"
      />
    </div>
    <div
      ref="bottomPaneEl"
      class="pane"
      :class="{ placing: library.pendingComponent, wiring: wireFrom !== null }"
      @wheel.prevent="onWheel('bottom', $event)"
      @mousedown="onMouseDown('bottom', $event)"
      @mousemove="onPaneMove('bottom', $event)"
      @mouseleave="onPaneLeave('bottom')"
    >
      <BoardSide
        :width="board.width"
        :height="board.height"
        :origin-x="board.originX"
        :origin-y="board.originY"
        :mirror="true"
        :view-box="viewBoxFor('bottom')"
        label="Bottom side"
        :components="board.components"
        :ghost="ghost.bottom"
        :ghost-rotation="ghostRot"
        :wires="wires"
        :wire-preview="wirePreview"
        :highlight="hoverNet"
        @hover="hoverNet = $event"
      />
    </div>
  </div>
</template>

<style scoped>
.board-workspace {
  flex: 1;
  display: flex;
  min-height: 0;
  gap: 2px;
  user-select: none;
}

.pane {
  flex: 1;
  min-width: 0;
  display: flex;
  overflow: hidden;
}

.pane.placing,
.pane.wiring {
  cursor: crosshair;
}
</style>