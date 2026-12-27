<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import BoardSide from './BoardSide.vue'
import { useLibraryStore } from '../stores/library'
import {
  boardAt,
  boardBorderAt,
  DEFAULT_BOARD_HEIGHT,
  DEFAULT_BOARD_WIDTH,
  fitPlacement,
  lowestPinOffset,
  moveBlocked,
  placedGeometry,
  rectOverlapsBoards,
  sideHasPads,
  type BoardState,
  type PlacedComponent,
  type Rotation,
} from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'
import { useUiStore } from '../stores/ui'
import {
  DEFAULT_WIRE_BEND,
  relocateWireEnds,
  wirePoints,
  WIRE_PALETTE,
  type ManhattanBend,
  type WireSize,
} from '../model/wire'
import { defaultRefPrefix, nextRef } from '../model/refprefix'
import { isPinPart } from '../model/component'
import { isBreadboard } from '../model/boardTemplates'
import { useDesignEdits } from '../composables/useDesignEdits'
import { useDesignNets } from '../composables/useDesignNets'
import { useHistoryStore } from '../stores/history'
import { uid } from '../utils/uid'

/**
 * Dual-side board view (Story 3.1): top side left, bottom side right.
 * Both panes share one physical viewport (Story 3.5): the bottom side is
 * the mirror of the top, so both panes stay on the same physical part of
 * the design while panning and zooming together. Wheel zooms both (Story
 * 3.4). Each pane renders every board of the design, and the bottom pane
 * reflects the WHOLE SET around one design axis (axisX below) — the back
 * side is the same layout seen from underneath: an E-shaped arrangement
 * reads as a 3, and cross-board wires line up because every board (and
 * every wire end) transforms through the one reflection.
 */

interface View {
  cx: number // physical board x at viewport center
  cy: number
  zoom: number
  /**
   * The design's mirror axis: the bottom pane reflects physical x around
   * it (display = 2*axisX - x). Sticky per design — set when the view is
   * first created — because it cancels out of what is visible (content and
   * viewBox reflect through the SAME axis) but must never move mid-gesture:
   * a live axis (e.g. the union centre) would make a dragged board freeze
   * on screen when it drags past the union's edge.
   */
  axisX: number
}

const workspace = useWorkspaceStore()
const library = useLibraryStore()
const ui = useUiStore()
// Story 8.5: Delete removes the pinned selection.
const { deletePinned } = useDesignEdits()
// Story 12.6: the design's nets — the one shared computation (useDesignNets)
// the net list and export use — passed to both panes for highlighting.
const { nets: designNets } = useDesignNets()
// Story 2.2: every edit records a pre-edit snapshot; Ctrl+Z/Ctrl+Y step back/forward.
const history = useHistoryStore()
// Story 12.6: a design's boards — the panes render all of them, and the
// first board keeps the design-level jobs (settings, trimming) until the
// per-board settings rework lands.
const boards = computed<BoardState[]>(() => workspace.activeDesign?.boards ?? [])

/**
 * Story 12.6: the union of every board's pad field — the view fits, clamps
 * and scales to this, so a multi-board design frames all its boards. For a
 * single-board design this is exactly that board, as before.
 */
const union = computed(() => {
  const list = boards.value
  if (list.length === 0) {
    return { minX: 0, maxX: DEFAULT_BOARD_WIDTH - 1, minY: 0, maxY: DEFAULT_BOARD_HEIGHT - 1 }
  }
  let minX = list[0].originX
  let maxX = list[0].originX + list[0].width - 1
  let minY = list[0].originY
  let maxY = list[0].originY + list[0].height - 1
  for (const b of list) {
    minX = Math.min(minX, b.originX)
    maxX = Math.max(maxX, b.originX + b.width - 1)
    minY = Math.min(minY, b.originY)
    maxY = Math.max(maxY, b.originY + b.height - 1)
  }
  return { minX, maxX, minY, maxY }
})

// View state per design so switching tabs keeps each design's framing.
const views = reactive<Record<number, View>>({})

function ensureView(): View {
  const id = workspace.activeId ?? -1
  if (!views[id]) {
    // Slightly under 1 so the board body has a margin inside the pane. The
    // centre uses the pad-field extent (width, not width-1) exactly as the
    // pre-multi-board view did, so a single board frames identically.
    const u = union.value
    views[id] = {
      cx: u.minX + (u.maxX - u.minX + 1) / 2,
      cy: u.minY + (u.maxY - u.minY + 1) / 2,
      zoom: 0.9,
      // The mirror axis starts at the union's middle — the same spot the
      // view centres on — and stays put for the design's lifetime.
      axisX: u.minX + (u.maxX - u.minX + 1) / 2,
    }
  }
  return views[id]
}

const view = computed<View>(ensureView)
watch(() => workspace.activeId, ensureView)
// Nets belong to a design; drop any highlight/pin when switching tabs.
watch(
  () => workspace.activeId,
  () => {
    ui.setHoverNetKey(null)
    ui.setPinned(null)
  },
)

// Epic 8: switching to select mode ends a half-drawn chain — select-mode
// clicks no longer commit segments, so a dangling rubber band would be a
// dead end.
watch(
  () => ui.mode,
  (m) => {
    if (m === 'select') cancelWire()
  },
)

// Story 9.4: an explicit board resize can leave the view centre outside the
// new bounds — pull it back inside. Story 12.6: the bounds are the union of
// the boards, so a board added above (or resized) keeps the view valid.
watch(
  () => [union.value.minX, union.value.maxX, union.value.minY, union.value.maxY],
  () => clampView(),
)

// Story 12.6: a new board stacks above the topmost one, into pad rows the
// view may not cover — the user should SEE it pop in. When the union no
// longer fits the current window, pull the view back to frame every board;
// when it still fits, leave the user's framing alone.
watch(
  () => boards.value.length,
  (n, old) => {
    if (old === undefined || n <= old) return
    const u = union.value
    const uw = u.maxX - u.minX + 1
    const uh = u.maxY - u.minY + 1
    const vw = unionWidth() / view.value.zoom
    const vh = (vw * sizes.top.h) / sizes.top.w
    const ccx = u.minX + uw / 2
    const ccy = u.minY + uh / 2
    const inside =
      Math.abs(view.value.cx - ccx) <= (vw - uw) / 2 &&
      Math.abs(view.value.cy - ccy) <= (vh - uh) / 2
    if (inside) return
    // Cap the zoom so the union fits (with a hair of margin) and re-centre.
    const maxZoom = (unionWidth() * sizes.top.h) / (sizes.top.w * uh)
    view.value.zoom = Math.min(view.value.zoom, Math.max(MIN_ZOOM, maxZoom * 0.95))
    view.value.cx = ccx
    view.value.cy = ccy
    clampView()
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

/**
 * Epic 11: in single-side view only the chosen pane shows; both-side view
 * shows the pair. The hidden pane stays mounted (v-show), so its zoom/pan
 * state and measured size survive the switch.
 */
function paneVisible(side: 'top' | 'bottom'): boolean {
  return ui.boardView === 'both' || ui.singleSide === side
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  // If the window loses focus while Shift is down, the keyup never arrives —
  // drop the held state so the hover setting doesn't stay inverted.
  window.addEventListener('blur', onBlur)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', onBlur)
})

/**
 * Epic 8: track whether Shift is held (so hover highlighting can flip while
 * the key is pressed), let Escape leave wire mode, and let Delete or
 * Backspace remove the pinned selection (Story 8.5). Shift key events only
 * update the held flag; other keys fall through to the Escape/Delete handling.
 */
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Shift') {
    ui.setShiftHeld(event.type === 'keydown')
    return
  }
  // Story 2.2: Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo.
  // Text fields keep the keys for native text undo, and a drag owns its
  // snapshot discipline, so undo waits for it to finish.
  if (
    event.type === 'keydown' &&
    (event.ctrlKey || event.metaKey) &&
    !inTextField(event) &&
    !nodeDrag &&
    !compDrag &&
    !boardDrag
  ) {
    const k = event.key.toLowerCase()
    if (k === 'z') {
      event.preventDefault()
      stepHistory(event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (k === 'y') {
      event.preventDefault()
      stepHistory('redo')
      return
    }
    // Epic 11: board-view shortcuts — Ctrl/Cmd+S switches to the
    // single-side view, Ctrl/Cmd+B back to the side-by-side pair, and in
    // single view Ctrl/Cmd+1/2 picks the Top/Bottom tab. preventDefault
    // keeps the browser's own save / tab-switch from firing alongside.
    if (k === 's') {
      event.preventDefault()
      ui.setBoardView('single')
      return
    }
    if (k === 'b') {
      event.preventDefault()
      ui.setBoardView('both')
      return
    }
    if (ui.boardView === 'single') {
      if (event.key === '1') {
        event.preventDefault()
        ui.setSingleSide('top')
        return
      }
      if (event.key === '2') {
        event.preventDefault()
        ui.setSingleSide('bottom')
        return
      }
    }
  }
  // Story 8.8: Escape during a node drag cancels it — the wire returns to
  // its original shape — and the drag consumes the key.
  if (nodeDrag && event.key === 'Escape' && event.type === 'keydown') {
    cancelNodeDrag()
    return
  }
  // Story 8.7: Escape during a component move puts it back where it started.
  if (compDrag && event.key === 'Escape' && event.type === 'keydown') {
    cancelCompDrag()
    return
  }
  // Story 12.6: Escape during a board drag puts the board back too.
  if (boardDrag && event.key === 'Escape' && event.type === 'keydown') {
    cancelBoardDrag()
    return
  }
  // Escape acts on the press only — handling the release too would run the
  // mode switch a second time (the first press may already have cancelled
  // the placement/chain, making the release look like a bare mode switch).
  if (event.key === 'Escape' && event.type === 'keydown') onEscape(event)
  // Story 8.5: Delete (or Backspace, laptop keyboards have no Delete key)
  // removes the pinned wire, net, or component. Text fields (net names) keep
  // the keys for themselves while focused.
  if (event.type === 'keydown' && (event.key === 'Delete' || event.key === 'Backspace')) {
    if (inTextField(event)) return
    deletePinned()
    return
  }
  // Story 1.3: configurable single-key shortcuts (select / wire / delete /
  // rotate). Keydown only, never inside a text field, and never with a
  // modifier held — Ctrl+W and friends stay the browser's business.
  if (event.type !== 'keydown' || inTextField(event)) return
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const k = event.key.length === 1 ? event.key.toLowerCase() : null
  if (k === null) return
  if (k === ui.shortcuts.delete) {
    deletePinned()
    return
  }
  if (k === ui.shortcuts.select || k === ui.shortcuts.wire) {
    // Switching tools cancels whatever is in flight — a pending component,
    // a half-drawn chain, a component move — exactly like the toolbar.
    cancelInProgress()
    ui.selectTool(k === ui.shortcuts.select ? 'select' : 'wire')
    return
  }
  if (k === ui.shortcuts.rotate) {
    // In-action modifier: rotate the dragged component around the held
    // point, rotate the pending component, or — while drawing a wire — flip
    // which Manhattan leg comes first (the same acts as Shift+wheel).
    if (compDrag) {
      rotateCompDrag(1)
    } else if (library.pendingComponent) {
      ghostRot.value = ((ghostRot.value + 1) % 4) as Rotation
    } else if (wireFrom.value) {
      manhattanBend.value = manhattanBend.value === 'hv' ? 'vh' : 'hv'
    }
    return
  }
  // Story 6.7: in wire mode, the number keys pick the wire size —
  // 1 tiny, 2 small, 3 medium, 4 large — like the size buttons do.
  if (ui.mode === 'wire') {
    const n = ['1', '2', '3', '4'].indexOf(k)
    if (n >= 0) {
      ui.setWireSize(SIZE_KEYS[n])
      return
    }
  }
}

// Story 6.7: number key → wire size, indexed by the digit's value.
const SIZE_KEYS: WireSize[] = ['tiny', 'small', 'medium', 'large']

/** Story 2.2: apply one undo/redo step to the active design, if possible. */
function stepHistory(step: 'undo' | 'redo'): void {
  const design = workspace.activeDesign
  if (!design) return
  const ok = step === 'undo' ? history.undo(design) : history.redo(design)
  if (!ok) return
  // The restored design may not contain what was pinned or hovered.
  ui.setPinned(null)
  ui.setHoverNetKey(null)
  ui.setHoverWireId(null)
}

/** Story 1.3: is the key event aimed at a text field (net names, inputs)? */
function inTextField(event: KeyboardEvent): boolean {
  const t = event.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

/** Story 1.3: drop pending placement, half-drawn chain and in-flight move. */
function cancelInProgress(): void {
  if (library.pendingComponent) {
    library.setPending(null)
    ghost.top = null
    ghost.bottom = null
  }
  if (wireFrom.value) cancelWire()
  if (compDrag) cancelCompDrag()
  if (boardDrag) cancelBoardDrag()
}

function onBlur(): void {
  ui.setShiftHeld(false)
}

const MIN_ZOOM = 0.3
const MAX_ZOOM = 40

/** Story 12.6: the view scales to the union of the boards' pad fields. */
function unionWidth(): number {
  const u = union.value
  return u.maxX - u.minX + 1
}

function unitsPerPixel(side: 'top' | 'bottom'): number {
  return unionWidth() / view.value.zoom / sizes[side].w
}

/**
 * Reflect a physical x across the design's mirror axis (Story 12.6's
 * whole-set model): the bottom pane is the design seen from underneath, so
 * EVERY display coordinate — board bodies, pads, wires, the viewBox itself —
 * runs through this one reflection. Content and viewBox share the axis, so
 * the bottom pane always shows the mirror of exactly the physical window
 * the top pane shows.
 */
function mirrorX(physical: number): number {
  return 2 * view.value.axisX - physical
}

/**
 * Story 3.5 (restored): the top pane uses the plain shared view rectangle.
 * The bottom pane mirrors that rectangle through the design axis (mirrorX),
 * which is what makes panning one pane drag the other the opposite way on
 * screen. Board content reflects through the SAME axis (BoardSide), so the
 * two panes show one physical window from the two sides of the set.
 */
function viewBoxFor(side: 'top' | 'bottom'): string {
  const vw = unionWidth() / view.value.zoom
  const size = sizes[side]
  const vh = (vw * size.h) / size.w
  const v = view.value
  const vx = side === 'top' ? v.cx - vw / 2 : mirrorX(v.cx) - vw / 2
  const vy = v.cy - vh / 2
  return `${vx} ${vy} ${vw} ${vh}`
}

function clampView(): void {
  const v = view.value
  const u = union.value
  v.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom))
  // The +11s match the pre-multi-board clamp (origin + size + 10 =
  // max + 11), so panning behaves identically for a single board.
  v.cx = Math.min(u.maxX + 11, Math.max(u.minX - 10, v.cx))
  v.cy = Math.min(u.maxY + 11, Math.max(u.minY - 10, v.cy))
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
  // Story 12.6: the bottom pane reflects the WHOLE design through the one
  // mirror axis, so undoing it is a single uniform reflection — no per-board
  // lookup. The physical point lands where the user sees the pad, on any
  // board, of any size.
  const physX = side === 'bottom' ? mirrorX(p.x) : p.x
  return { x: Math.round(physX), y: Math.round(p.y) }
}

/**
 * Story 12.6: the unrounded display point of an event in a pane's SVG —
 * no mirror undo, no grid snap. Callers that need physical coordinates
 * (board hit-tests) reflect the bottom pane's point through the design's
 * mirror axis first; board drags use pixel deltas plus the pane's sign.
 */
function displayPoint(
  side: 'top' | 'bottom',
  event: MouseEvent,
): { x: number; y: number } | null {
  const el = side === 'top' ? topPaneEl.value : bottomPaneEl.value
  const svg = el?.querySelector<SVGSVGElement>('svg')
  const ctm = svg?.getScreenCTM()
  if (!el || !svg || !ctm) return null
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
  return { x: p.x, y: p.y }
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
  // Story 12.6: the board under the cursor is the target — outside every
  // board the first board answers, placing (and growing) it as before.
  const target = boardAt(design.boards, spot.x, spot.y)
  // Story 12.5: a side without pads takes no placements — the click does
  // nothing and the part stays pending, like any refused placement.
  if (!sideHasPads(target, side)) return
  // The lowest-numbered pin lands on the clicked pad (Story 5.3 tweak).
  const off = lowestPinOffset(comp, ghostRot.value)
  const placed: PlacedComponent = {
    id: uid(),
    guid: comp.guid,
    side,
    x: spot.x - off.x,
    y: spot.y - off.y,
    rotation: ghostRot.value,
    // Story 5.4: U0, U1, … — next free number for this part's prefix,
    // numbered per board (Story 12.6).
    ref: nextRef(
      target.components.map((c) => c.ref),
      defaultRefPrefix(comp),
    ),
    // Story 5.5: the instance starts life named after its part; the
    // component list lets the user rename it per placement.
    name: comp.name,
  }
  // One hole, one lead: if any pin of the component would land on a pad that
  // already carries a pin (from any placed component, either side, any
  // board), the click does nothing at all — the part stays pending and the
  // mode is unchanged, as if the click never happened. Checked before
  // fitPlacement so a refused click leaves no trace, not even a grown board.
  const geo = placedGeometry(comp, placed)
  for (const p of geo.pins) {
    if (padHasPin(design.boards.flatMap((b) => b.components), p.x, p.y)) return
  }
  // Story 2.2: one undo entry per placement (refused clicks record nothing).
  history.record(design)
  // Story 3.3: keep it on the board, growing the board if needed. Story
  // 12.1: with the size locked the board never grows — an off-edge placement
  // still commits, the component just hangs off the edge. Story 12.8: a
  // breadboard is fixed, so it never grows either (off-edge parts hang off,
  // exactly like a locked board).
  if (!target.lockSize && !isBreadboard(target)) {
    // Story 12.6: auto-grow is refused when the grown board would land on a
    // neighbouring board's pad field — the growth is put back and the part
    // commits hanging off the edge, exactly like a locked or breadboard
    // board. The placement itself is never refused for it.
    const oX = target.originX
    const oY = target.originY
    const w = target.width
    const h = target.height
    fitPlacement(target, placed, comp)
    if (
      rectOverlapsBoards(design.boards, target, target.originX, target.originY, target.width, target.height)
    ) {
      target.originX = oX
      target.originY = oY
      target.width = w
      target.height = h
    }
  }
  target.components.push(placed)
  // Placement is sticky: the component stays on the cursor so the user can
  // place copies until they pick another component or press Escape (which
  // returns to wire mode). Rotation is kept too, for repeated same-orientation
  // placement.
}

function onEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  let cancelled = false
  if (library.pendingComponent) {
    library.setPending(null)
    ghost.top = null
    ghost.bottom = null
    cancelled = true
  }
  if (wireFrom.value) {
    cancelWire()
    cancelled = true
  }
  // Epic 8: with nothing to cancel, Escape also leaves wire mode — but only
  // when the user meant to switch modes, not just to end a chain.
  if (!cancelled && ui.mode === 'wire') ui.setMode('select')
}

// --- Epic 6: drawing wires (Stories 6.1/6.4) ---

interface WireDraft {
  side: 'top' | 'bottom'
  x: number
  y: number
  /**
   * Story 12.6: the board the chain started on — committed segments land in
   * that board's wire list. Later clicks may land on another board (the
   * geometry allows cross-board wires; their net-list home arrives with the
   * cross-board wiring work).
   */
  board: BoardState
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
 * Whether any placed component already has a pin on this pad. Pins are
 * physical — one hole, one lead — so occupancy ignores which side a pin is
 * drawn on: a top-side pin occupies the pad for the bottom side too. Covers
 * every pin source: manually placed parts, wiring-tool pins, and component
 * pins alike.
 */
function padHasPin(components: PlacedComponent[], x: number, y: number): boolean {
  for (const placed of components) {
    const comp = library.components.find((c) => c.guid === placed.guid)
    if (!comp) continue
    for (const p of placedGeometry(comp, placed).pins) {
      if (p.x === x && p.y === y) return true
    }
  }
  return false
}

/**
 * Epic 8: a wire end the tool solders to a pad that carries no component pin
 * gets a pin there — a placed instance of the library's "Pin" part — so it
 * carries a reference designator (TP0, TP1, …) and a pin name (TP0-1) exactly
 * like the pins of an explicitly placed component, and joins whatever net that
 * pad touches. Idempotent: a pad that already has a pin (component pin or an
 * earlier wiring pin) is left alone, so chains and re-taps don't pile up and
 * pins never overlap.
 */
function ensureWirePin(x: number, y: number, side: 'top' | 'bottom'): void {
  const design = workspace.activeDesign
  if (!design) return
  // Any pin already on this pad — a component pin or a wiring pin, on any
  // board?
  if (padHasPin(design.boards.flatMap((b) => b.components), x, y)) return
  const pinPart = library.components.find(isPinPart)
  if (!pinPart) return // no "Pin" part in the library — nothing to name it with
  // Story 12.6: the pin lands on the board holding the soldered point.
  const target = boardAt(design.boards, x, y)
  const placed: PlacedComponent = {
    id: uid(),
    guid: pinPart.guid,
    side,
    x,
    y,
    rotation: 0,
    ref: nextRef(
      target.components.map((c) => c.ref),
      defaultRefPrefix(pinPart),
    ),
    name: pinPart.name,
  }
  target.components.push(placed)
}

/**
 * Commit the segment from the wire's start to `to`, then chain: the next
 * segment starts right here, so a run of clicks draws a connected polyline.
 * Escape ends the chain and the already-drawn segments stay. `via` marks the
 * landing point as a free bend point (Story 6.6) instead of a connection.
 */
function commitSegment(to: GhostSpot, via: boolean): void {
  const from = wireFrom.value
  if (!from) return
  // Story 2.2: one undo entry per committed segment (undo removes the whole
  // segment, pins the click named, and restores the chain state).
  if (workspace.activeDesign) history.record(workspace.activeDesign)
  // Story 12.6: the segment lands in the chain's starting board's wire list.
  from.board.wires.push({
    id: uid(),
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
  // Epic 8: a soldered end of this segment puts a named pin on a bare pad.
  if (!chainStartVia.value) ensureWirePin(from.x, from.y, from.side)
  if (!via) ensureWirePin(to.x, to.y, from.side)
  // The chain continues on its starting board even when a click landed
  // elsewhere (Story 12.6).
  wireFrom.value = { side: from.side, x: to.x, y: to.y, board: from.board }
  wireCursor.value = to
  chainStartVia.value = via
}

function wireClick(side: 'top' | 'bottom', event: MouseEvent): void {
  // Story 12.5: the padless side is the wiring side of a single-sided board
  // — wires draw and connect to pins there exactly as on the pad side; only
  // the holes are missing.
  const spot = wireCursor.value ?? pointFromEvent(side, event)
  const from = wireFrom.value
  if (!from) {
    // Story 12.6: the chain starts on the board under the click.
    wireFrom.value = {
      side,
      x: spot.x,
      y: spot.y,
      board: boardAt(boards.value, spot.x, spot.y),
    }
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

/**
 * Epic 8: a left click on an existing wire (wire mode) solders the closest
 * point on the wire and starts a new chain from it, so the user can tap into
 * a run of copper without hunting for its ends. A mid-span tap splits the
 * wire at the clicked pad — a connection pin lands exactly where the user
 * clicked and both halves share it as a soldered joint, joining the wire's
 * net. An endpoint tap solders that end (a via tip becomes a connection); a
 * tap on a Manhattan bend splits the wire so the bend becomes the joint.
 */
function onWirePress(wireId: string, side: 'top' | 'bottom', event: MouseEvent): void {
  const design = workspace.activeDesign
  if (!design) return
  // Story 12.6: the wire lives on one board — find its home before editing.
  const home = design.boards.find((b) => b.wires.some((wire) => wire.id === wireId))
  if (!home) return
  const w = home.wires.find((wire) => wire.id === wireId)
  if (!w) return
  // Story 2.2: a tap solders, splits or unsolders — every path here mutates,
  // so one undo entry covers the whole tap.
  history.record(design)
  const p = pointFromEvent(side, event)
  const pts = wirePoints(w)
  const idx = home.wires.indexOf(w)
  // Closest point ON the wire: project the click onto every segment of the
  // path. A tap near a vertex lands on the vertex (endpoint or Manhattan
  // bend); a tap mid-span lands between vertices, on the wire itself.
  let spot = pts[0]
  let spotD = Infinity
  let spotSeg = 0
  let spotT = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    const t =
      len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
    const qx = a.x + t * dx
    const qy = a.y + t * dy
    const d = (qx - p.x) ** 2 + (qy - p.y) ** 2
    if (d < spotD) {
      spotD = d
      spot = { x: qx, y: qy }
      spotSeg = i
      spotT = t
    }
  }

  // Split the wire at point J: J becomes a soldered joint shared by both
  // halves; the original via flags stay on the outer ends.
  const splitAt = (jx: number, jy: number): void => {
    const base = {
      side: w.side,
      color: w.color,
      size: w.size,
      routing: w.routing,
      ...(w.bend ? { bend: w.bend } : {}),
    }
    home.wires.splice(
      idx,
      1,
      {
        ...base,
        id: uid(),
        x1: w.x1,
        y1: w.y1,
        x2: jx,
        y2: jy,
        ...(w.via1 ? { via1: true } : {}),
      },
      {
        ...base,
        id: uid(),
        x1: jx,
        y1: jy,
        x2: w.x2,
        y2: w.y2,
        ...(w.via2 ? { via2: true } : {}),
      },
    )
  }

  const isVertex = spotT === 0 || spotT === 1
  const vertex = spotT === 1 ? pts[spotSeg + 1] : pts[spotSeg]
  const isBend = pts.length === 3 && vertex === pts[1]
  // A mid-span tap solders at the clicked pad (the click point snapped to the
  // grid); a vertex tap solders at the vertex itself.
  const tapX = isVertex || isBend ? vertex.x : Math.round(spot.x)
  const tapY = isVertex || isBend ? vertex.y : Math.round(spot.y)
  const tapAtStart = tapX === pts[0].x && tapY === pts[0].y
  const tapAtEnd = tapX === w.x2 && tapY === w.y2

  if (isBend) {
    // The click landed on the bend: split the wire there so the bend becomes
    // a soldered joint shared by both halves.
    splitAt(vertex.x, vertex.y)
  } else if (isVertex || tapAtStart || tapAtEnd) {
    // An endpoint tap (or a mid-span tap that rounds onto an endpoint):
    // solder the endpoint — a via tip becomes a connection at that pad.
    if (tapAtStart) delete w.via1
    else delete w.via2
  } else {
    // Mid-span tap: split the wire at the clicked pad so the new pin lands
    // exactly where the user clicked and both halves share it as a joint.
    splitAt(tapX, tapY)
  }

  // Epic 8: the soldered point is now a connection, so put a named pin on it
  // (a bare pad gets a TP instance; a pad that already has a pin is left be).
  ensureWirePin(tapX, tapY, side)

  // Start the new chain on the soldered point (a left click connects), on
  // the board holding it (Story 12.6).
  wireFrom.value = {
    side,
    x: tapX,
    y: tapY,
    board: boardAt(boards.value, tapX, tapY),
  }
  wireCursor.value = { x: tapX, y: tapY }
  chainStartVia.value = false
}

// --- Story 3.4: wheel zoom, anchored at the cursor ---
function onWheel(side: 'top' | 'bottom', event: WheelEvent): void {
  const el = side === 'top' ? topPaneEl.value : bottomPaneEl.value
  if (!el) return

  // Story 6.7: Ctrl+wheel steps through the palette — up advances (red →
  // orange), down retreats (red → white), wrapping at the ends. The
  // preventDefault keeps the browser from zooming the page.
  if (event.ctrlKey) {
    event.preventDefault()
    const names = Object.keys(WIRE_PALETTE)
    const i = Math.max(0, names.indexOf(ui.wireColor))
    const step = event.deltaY < 0 ? 1 : -1
    ui.setWireColor(names[(i + step + names.length) % names.length])
    return
  }

  // Rotating a component mid-move spins it around the held point. Plain
  // wheel is still zoom.
  if (compDrag && event.shiftKey) {
    rotateCompDrag(event.deltaY < 0 ? 1 : 3)
    return
  }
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
  // Story 3.4: zoom anchors at the cursor. The SVG's own screen transform
  // gives the exact viewBox-space point under it, whatever letterboxing,
  // pane labels or stale pane sizes do to the layout — the manual pixel
  // math drifted in single-side view, where the pane's aspect ratio differs
  // from the side-by-side layout (the same reason pointFromEvent uses the
  // CTM). Story 3.5: the bottom pane's viewBox mirrors the view through the
  // design's mirror axis, so its anchor is computed in that mirrored space.
  const svg = el.querySelector<SVGSVGElement>('svg')
  const ctm = svg?.getScreenCTM()
  if (!svg || !ctm) return
  const dp = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())

  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  const oldZoom = view.value.zoom
  view.value.zoom *= factor
  clampView()
  // The factor actually applied — clampView may have hit the zoom limits.
  const f = view.value.zoom / oldZoom

  // Keep the cursor's point fixed. Zooming in multiplies the zoom by f, so
  // the visible width shrinks to 1/f of its old size; the centre must move
  // toward the cursor's point by (1 - 1/f) of the way (NOT (1 - f) — that
  // only agrees at the exact centre, which is why a wrong sign there looked
  // fine until the cursor sat off-centre). The bottom pane's centre lives in
  // the mirrored space (mirrorX of cx); shift it there and map back.
  // Vertical is never mirrored.
  const g = 1 - 1 / f
  const v = view.value
  if (side === 'top') {
    v.cx += (dp.x - v.cx) * g
  } else {
    const m = mirrorX(v.cx)
    v.cx = mirrorX(m + (dp.x - m) * g)
  }
  v.cy += (dp.y - v.cy) * g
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
    // Epic 8: in select mode, a click that reaches the pane (empty board,
    // pads, joint pins — items stop their own presses) clears the pin.
    if (ui.mode === 'select') {
      ui.setPinned(null)
      // Story 12.6: a press on a board's border margin (its body outside
      // the pad field) starts a board drag — the press that never travels
      // stays the click that just cleared the pin. The bottom pane reflects
      // the whole set, so undo the reflection once and hit-test in physical
      // coordinates, exactly as the top pane does.
      const dp = displayPoint(side, event)
      const b = dp
        ? boardBorderAt(
            boards.value,
            side === 'bottom' ? mirrorX(dp.x) : dp.x,
            dp.y,
          )
        : null
      if (b) startBoardDrag(b, side, event)
      return
    }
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
  // Story 3.5 (restored): the bottom pane's view is mirrored through the
  // design's axis, so dragging IT moves the physical centre the other way —
  // the two panes drag opposite on screen (drag the top left, the bottom goes
  // right). Dragging either pane still moves that pane's content with the
  // cursor. Vertical is not mirrored: the mirror axis is vertical.
  if (drag.side === 'top') {
    view.value.cx -= dx * ux
  } else {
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

// --- Story 8.8: dragging a wire's grab node to re-route it ---

interface NodeDrag {
  wireId: string
  kind: 'start' | 'end' | 'bend'
  /** The wire's geometry when the press started, for Escape to restore. */
  orig: { x1: number; y1: number; x2: number; y2: number; mid?: { x: number; y: number } }
  moved: boolean
  /** Story 2.2: the drag's undo entry was recorded before its first mutation. */
  recorded: boolean
  startX: number
  startY: number
}

let nodeDrag: NodeDrag | null = null

/** A press without this much travel stays a click (pins the wire). */
const NODE_DRAG_SLOP_PX = 3

function onNodeDrag(wireId: string, kind: 'start' | 'end' | 'bend', event: MouseEvent): void {
  const design = workspace.activeDesign
  // Story 12.6: the wire's board is wherever the wire lives.
  const home = design?.boards.find((b) => b.wires.some((wire) => wire.id === wireId))
  const w = home?.wires.find((wire) => wire.id === wireId)
  if (!home || !w) return
  nodeDrag = {
    wireId,
    kind,
    orig: {
      x1: w.x1,
      y1: w.y1,
      x2: w.x2,
      y2: w.y2,
      ...(w.mid ? { mid: { x: w.mid.x, y: w.mid.y } } : {}),
    },
    moved: false,
    recorded: false,
    startX: event.clientX,
    startY: event.clientY,
  }
  window.addEventListener('mousemove', onNodeDragMove)
  window.addEventListener('mouseup', onNodeDragUp)
}

/** Which pane contains the cursor, if any — a drag may cross panes. */
function paneUnder(clientX: number, clientY: number): 'top' | 'bottom' | null {
  for (const [side, el] of [
    ['top', topPaneEl.value],
    ['bottom', bottomPaneEl.value],
  ] as const) {
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return side
    }
  }
  return null
}

function onNodeDragMove(event: MouseEvent): void {
  const nd = nodeDrag
  if (!nd) return
  if (!nd.moved) {
    const dx = event.clientX - nd.startX
    const dy = event.clientY - nd.startY
    if (dx * dx + dy * dy < NODE_DRAG_SLOP_PX * NODE_DRAG_SLOP_PX) return
    nd.moved = true
  }
  const design = workspace.activeDesign
  const w = design?.boards.flatMap((b) => b.wires).find((wire) => wire.id === nd.wireId)
  if (!design || !w) return
  const side = paneUnder(event.clientX, event.clientY)
  if (!side) return // over the toolbar or menus: hold the last position
  // Story 2.2: one snapshot before the drag's first mutation — clicks that
  // never move, and drags that end over the toolbar, record nothing.
  if (!nd.recorded) {
    history.record(design)
    nd.recorded = true
  }
  const spot = pointFromEvent(side, event)
  // The moved point keeps its kind: an end stays via/joint (its flags are
  // untouched), a bend becomes an explicit bend point at the new pad.
  if (nd.kind === 'start') {
    w.x1 = spot.x
    w.y1 = spot.y
  } else if (nd.kind === 'end') {
    w.x2 = spot.x
    w.y2 = spot.y
  } else {
    w.mid = { x: spot.x, y: spot.y }
  }
}

function onNodeDragUp(event: MouseEvent): void {
  const finished = nodeDrag
  nodeDrag = null
  window.removeEventListener('mousemove', onNodeDragMove)
  window.removeEventListener('mouseup', onNodeDragUp)
  if (!finished) return
  if (!finished.moved) {
    // Story 8.8: a click without dragging keeps the pin-highlight behaviour
    // (Story 8.3) — unless the wire was deleted mid-press. Story 8.4:
    // Ctrl/Cmd-click adds the wire to the selection.
    const design = workspace.activeDesign
    if (design?.boards.some((b) => b.wires.some((wire) => wire.id === finished.wireId))) {
      ui.togglePinned({ kind: 'wire', id: finished.wireId }, event.ctrlKey || event.metaKey)
    }
  }
}

/** Story 8.8: Escape restores the wire's original shape and ends the drag. */
function cancelNodeDrag(): void {
  const finished = nodeDrag
  nodeDrag = null
  window.removeEventListener('mousemove', onNodeDragMove)
  window.removeEventListener('mouseup', onNodeDragUp)
  if (!finished) return
  // Story 2.2: a cancelled re-route is not an edit — forget its snapshot.
  if (finished.recorded && workspace.activeDesign) history.discardLast(workspace.activeDesign)
  const w = workspace.activeDesign?.boards
    .flatMap((b) => b.wires)
    .find((wire) => wire.id === finished.wireId)
  if (!w) return
  w.x1 = finished.orig.x1
  w.y1 = finished.orig.y1
  w.x2 = finished.orig.x2
  w.y2 = finished.orig.y2
  if (finished.orig.mid) w.mid = { x: finished.orig.mid.x, y: finished.orig.mid.y }
  else delete w.mid
}

// --- Story 8.7: dragging a placed component to a new spot ---

interface CompDrag {
  id: string
  /** The component's origin and rotation when the press started, for Escape. */
  orig: { x: number; y: number; rotation: Rotation }
  /** Offset from the grabbed pad to the component origin, in pads. */
  offX: number
  offY: number
  moved: boolean
  /** Story 2.2: the drag's undo entry was recorded before its first mutation. */
  recorded: boolean
  startX: number
  startY: number
  /** The physical board point last under the cursor, for mid-drag rotation. */
  lastSpot: { x: number; y: number }
}

let compDrag: CompDrag | null = null

function onCompDrag(id: string, event: MouseEvent): void {
  // Story 12.6: the component lives on one board — find it wherever it is.
  const placed = workspace.activeDesign?.boards
    .flatMap((b) => b.components)
    .find((c) => c.id === id)
  if (!placed) return
  const side = paneUnder(event.clientX, event.clientY)
  if (!side) return
  const spot = pointFromEvent(side, event)
  compDrag = {
    id,
    orig: { x: placed.x, y: placed.y, rotation: placed.rotation },
    offX: spot.x - placed.x,
    offY: spot.y - placed.y,
    moved: false,
    recorded: false,
    startX: event.clientX,
    startY: event.clientY,
    lastSpot: { x: spot.x, y: spot.y },
  }
  window.addEventListener('mousemove', onCompDragMove)
  window.addEventListener('mouseup', onCompDragUp)
}

function endCompDrag(): void {
  compDrag = null
  window.removeEventListener('mousemove', onCompDragMove)
  window.removeEventListener('mouseup', onCompDragUp)
}

function onCompDragMove(event: MouseEvent): void {
  const cd = compDrag
  if (!cd) return
  if (!cd.moved) {
    const dx = event.clientX - cd.startX
    const dy = event.clientY - cd.startY
    if (dx * dx + dy * dy < NODE_DRAG_SLOP_PX * NODE_DRAG_SLOP_PX) return
    cd.moved = true
  }
  const design = workspace.activeDesign
  const placed = design?.boards.flatMap((b) => b.components).find((c) => c.id === cd.id)
  if (!design || !placed) return
  const side = paneUnder(event.clientX, event.clientY)
  if (!side) return // over the toolbar or menus: hold the last position
  // Story 2.2: one snapshot before the drag's first mutation — a click that
  // never moves, and a drag that ends over the toolbar, record nothing.
  if (!cd.recorded) {
    history.record(design)
    cd.recorded = true
  }
  const spot = pointFromEvent(side, event)
  cd.lastSpot = { x: spot.x, y: spot.y }
  placed.x = spot.x - cd.offX
  placed.y = spot.y - cd.offY
}

/**
 * Rotate the dragged component a quarter-turn (dir +1 forward, +3 back)
 * around the point being held: the component turns, and the grab offset
 * turns with it, so the same board point stays under the cursor and the
 * component keeps following the mouse from there.
 */
function rotateCompDrag(dir: 1 | 3): void {
  const cd = compDrag
  if (!cd) return
  const design = workspace.activeDesign
  const placed = design?.boards.flatMap((b) => b.components).find((c) => c.id === cd.id)
  if (!design || !placed) return
  // Story 2.2: one snapshot before the drag's first mutation — whether that
  // was the first movement or the first rotation.
  if (!cd.recorded) {
    history.record(design)
    cd.recorded = true
  }
  placed.rotation = ((((placed.rotation + dir) % 4) + 4) % 4) as Rotation
  const offX = cd.offX
  const offY = cd.offY
  if (dir === 1) {
    cd.offX = -offY
    cd.offY = offX
  } else {
    cd.offX = offY
    cd.offY = -offX
  }
  placed.x = cd.lastSpot.x - cd.offX
  placed.y = cd.lastSpot.y - cd.offY
}

function onCompDragUp(event: MouseEvent): void {
  const cd = compDrag
  if (!cd) return
  const design = workspace.activeDesign
  const placed = design?.boards.flatMap((b) => b.components).find((c) => c.id === cd.id)
  if (!cd.moved) {
    // A press without travel is a click: pin/unpin the component (8.3);
    // Ctrl/Cmd-click adds it to the selection (Story 8.4).
    endCompDrag()
    if (placed) ui.togglePinned({ kind: 'component', id: cd.id }, event.ctrlKey || event.metaKey)
    return
  }
  if (!design || !placed) {
    endCompDrag()
    return
  }
  // A refused drop keeps the component on the cursor for another try, so the
  // drag keeps listening; a valid drop commits and ends it.
  const libComp = library.components.find((c) => c.guid === placed.guid)
  if (!libComp) return
  const otherPinPads = new Set<string>()
  // Story 12.6: occupancy is physical — a pin on any board blocks the move.
  for (const other of design.boards.flatMap((b) => b.components)) {
    if (other.id === cd.id) continue
    const part = library.components.find((c) => c.guid === other.guid)
    if (!part) continue
    for (const p of placedGeometry(part, other).pins) otherPinPads.add(`${p.x},${p.y}`)
  }
  const ownPinPads = new Set<string>()
  for (const p of placedGeometry(libComp, { ...placed, x: cd.orig.x, y: cd.orig.y, rotation: cd.orig.rotation }).pins) {
    ownPinPads.add(`${p.x},${p.y}`)
  }
  if (moveBlocked(placedGeometry(libComp, placed).pins, otherPinPads, ownPinPads)) return
  // Story 12.1: the size lock only stops the board growing — moving a
  // component off the edge is always allowed (the board has never expanded
  // on moves; that is Story 12.9), so nothing extra to check here.
  commitCompDrag(cd, placed)
}

/**
 * Commit a valid move (the origin is already live in the model): wires
 * soldered to the moved pins follow them, each stretched wire redrawing as a
 * single straight segment. Wires soldered elsewhere, via tips and mid-span
 * passes keep their drawn path — that soldering simply ends.
 */
function commitCompDrag(cd: CompDrag, placed: PlacedComponent): void {
  endCompDrag()
  const design = workspace.activeDesign
  const libComp = design
    ? library.components.find((c) => c.guid === placed.guid)
    : undefined
  if (!design || !libComp) return
  const before = placedGeometry(libComp, {
    ...placed,
    x: cd.orig.x,
    y: cd.orig.y,
    rotation: cd.orig.rotation,
  }).pins
  const after = placedGeometry(libComp, placed).pins
  const remap = new Map<string, { x: number; y: number }>()
  for (let i = 0; i < before.length; i++) {
    remap.set(`${before[i].x},${before[i].y}`, { x: after[i].x, y: after[i].y })
  }
  // Story 12.6: wires soldered to the moved pins may live on any board.
  for (const b of design.boards) {
    b.wires = relocateWireEnds(b.wires, remap)
  }
}

/** Story 8.7: Escape mid-move puts the component back where it started. */
function cancelCompDrag(): void {
  const cd = compDrag
  if (!cd) return
  endCompDrag()
  // Story 2.2: a cancelled move is not an edit — forget its snapshot.
  if (cd.recorded && workspace.activeDesign) history.discardLast(workspace.activeDesign)
  const placed = workspace.activeDesign?.boards
    .flatMap((b) => b.components)
    .find((c) => c.id === cd.id)
  if (!placed) return
  placed.x = cd.orig.x
  placed.y = cd.orig.y
  placed.rotation = cd.orig.rotation
}

// --- Story 12.6: dragging a board by its border margin ---

interface BoardDrag {
  board: BoardState
  side: 'top' | 'bottom'
  /** The board's origin when the press started, for cancel and snap-back. */
  origX: number
  origY: number
  moved: boolean
  /** Story 2.2: the drag's undo entry was recorded before its first mutation. */
  recorded: boolean
  startX: number
  startY: number
}

let boardDrag: BoardDrag | null = null

function startBoardDrag(b: BoardState, side: 'top' | 'bottom', event: MouseEvent): void {
  boardDrag = {
    board: b,
    side,
    origX: b.originX,
    origY: b.originY,
    moved: false,
    recorded: false,
    startX: event.clientX,
    startY: event.clientY,
  }
  window.addEventListener('mousemove', onBoardDragMove)
  window.addEventListener('mouseup', onBoardDragUp)
}

function endBoardDrag(): void {
  boardDrag = null
  window.removeEventListener('mousemove', onBoardDragMove)
  window.removeEventListener('mouseup', onBoardDragUp)
}

/**
 * Move a board to a new pad-grid origin, carrying its components and wires
 * along — everything on it keeps its place on the board. The drag applies
 * absolute deltas from the press origin, so cancelling is the same call
 * with the original origin back.
 *
 * Story 12.6: a cross-board wire's far end is anchored in the other board's
 * pad field, so it never travels with a wholesale translation. When the
 * wire's home board moves, the anchored end stays soldered to its neighbour
 * and the wire stretches across; when the anchored-in board moves, that end
 * travels with it and the home end stays. The bend point is copper on the
 * wire's home board, so it travels with the home board only.
 *
 * `anchorX`/`anchorY` is where the board sat when the drag began: every
 * anchoring decision runs against that frame, never the board's transient
 * position mid-drag. (A drag may sweep the moving board's field over a
 * neighbour's pads — overlap is only refused at drop — and per-frame
 * membership would drag the neighbour's wire ends along for the ride.)
 * Outside a drag there is no transient position, so the origin itself is
 * the anchor.
 */
function moveBoardTo(
  design: { boards: BoardState[] },
  b: BoardState,
  tx: number,
  ty: number,
  anchorX = b.originX,
  anchorY = b.originY,
): void {
  const dx = tx - b.originX
  const dy = ty - b.originY
  if (dx === 0 && dy === 0) return
  const atAnchor = (board: BoardState, x: number, y: number): boolean => {
    const ox = board === b ? anchorX : board.originX
    const oy = board === b ? anchorY : board.originY
    return x >= ox && x < ox + board.width && y >= oy && y < oy + board.height
  }
  // True when the point was soldered into another board's pad field at the
  // anchor frame — the wire end stays with that neighbour, not here.
  const foreign = (x: number, y: number): boolean =>
    design.boards.some((o) => o !== b && atAnchor(o, x, y))
  for (const hb of design.boards) {
    for (const w of hb.wires) {
      if (hb === b) {
        // The moving board's own wires: every end travels except the ones
        // anchored in another board's pad field at the anchor frame.
        if (!foreign(w.x1, w.y1)) {
          w.x1 += dx
          w.y1 += dy
        }
        if (!foreign(w.x2, w.y2)) {
          w.x2 += dx
          w.y2 += dy
        }
        if (w.mid) {
          w.mid.x += dx
          w.mid.y += dy
        }
      } else if (atAnchor(b, w.x1, w.y1) || atAnchor(b, w.x2, w.y2)) {
        // Another board's wires: only the ends that sat on this board's
        // pads at the anchor frame travel with it; the rest of the wire
        // stays home and stretches across.
        if (atAnchor(b, w.x1, w.y1)) {
          w.x1 += dx
          w.y1 += dy
        }
        if (atAnchor(b, w.x2, w.y2)) {
          w.x2 += dx
          w.y2 += dy
        }
      }
    }
  }
  b.originX = tx
  b.originY = ty
  for (const c of b.components) {
    c.x += dx
    c.y += dy
  }
}

function onBoardDragMove(event: MouseEvent): void {
  const bd = boardDrag
  if (!bd) return
  if (!bd.moved) {
    const dx = event.clientX - bd.startX
    const dy = event.clientY - bd.startY
    if (dx * dx + dy * dy < NODE_DRAG_SLOP_PX * NODE_DRAG_SLOP_PX) return
    bd.moved = true
  }
  const design = workspace.activeDesign
  if (!design || !design.boards.includes(bd.board)) return
  // Story 2.2: one snapshot before the drag's first mutation — a press that
  // never travels records nothing.
  if (!bd.recorded) {
    history.record(design)
    bd.recorded = true
  }
  // Pixel deltas in the pane the drag started on. The top pane moves the
  // board WITH the cursor; the bottom pane reflects the whole set, so its
  // board must move AGAINST the physical x to follow the cursor on screen
  // (drag right there -> the reflected board slides right, physically
  // left). Vertical is never mirrored.
  const ux = unitsPerPixel(bd.side)
  const sx = Math.round((event.clientX - bd.startX) * ux)
  const sy = Math.round((event.clientY - bd.startY) * ux)
  const tx = bd.side === 'top' ? bd.origX + sx : bd.origX - sx
  const ty = bd.origY + sy
  // Story 12.6: cross-board anchoring is judged against the press frame,
  // never the board's transient mid-drag position.
  moveBoardTo(design, bd.board, tx, ty, bd.origX, bd.origY)
}

function onBoardDragUp(): void {
  const bd = boardDrag
  if (!bd) return
  endBoardDrag()
  if (!bd.moved) return // a press that never travelled is the pane's click
  const design = workspace.activeDesign
  if (!design || !design.boards.includes(bd.board)) return
  // Story 12.6: a drop that would land on another board's pad field cancels
  // the move — the board snaps back to where it started, and its undo entry
  // goes with it. Boards never overlap.
  if (
    rectOverlapsBoards(
      design.boards,
      bd.board,
      bd.board.originX,
      bd.board.originY,
      bd.board.width,
      bd.board.height,
    )
  ) {
    moveBoardTo(design, bd.board, bd.origX, bd.origY, bd.origX, bd.origY)
    if (bd.recorded) history.discardLast(design)
    return
  }
  // A valid drop: the board and its contents are already live in the model,
  // and the recorded snapshot is the drag's single undo entry.
}

/** Story 12.6: Escape mid-drag puts the board back where it started. */
function cancelBoardDrag(): void {
  const bd = boardDrag
  if (!bd) return
  endBoardDrag()
  const design = workspace.activeDesign
  // Story 2.2: a cancelled drag is not an edit — forget its snapshot.
  if (bd.recorded && design) history.discardLast(design)
  if (!design || !design.boards.includes(bd.board)) return
  moveBoardTo(design, bd.board, bd.origX, bd.origY, bd.origX, bd.origY)
}

onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onNodeDragMove)
  window.removeEventListener('mouseup', onNodeDragUp)
  window.removeEventListener('mousemove', onCompDragMove)
  window.removeEventListener('mouseup', onCompDragUp)
  window.removeEventListener('mousemove', onBoardDragMove)
  window.removeEventListener('mouseup', onBoardDragUp)
})
</script>

<template>
  <div class="board-workspace" @contextmenu.prevent>
    <!-- Epic 11: single-side view puts a Top/Bottom tab pair above the one
         visible pane; both-side view shows the pair with no tabs. -->
    <div
      v-if="ui.boardView === 'single'"
      class="side-tabs"
      role="tablist"
      aria-label="Board side"
    >
      <button
        role="tab"
        :aria-selected="ui.singleSide === 'top'"
        :class="{ active: ui.singleSide === 'top' }"
        title="Top side (Ctrl+1)"
        @click="ui.setSingleSide('top')"
      >
        Top
      </button>
      <button
        role="tab"
        :aria-selected="ui.singleSide === 'bottom'"
        :class="{ active: ui.singleSide === 'bottom' }"
        title="Bottom side (Ctrl+2)"
        @click="ui.setSingleSide('bottom')"
      >
        Bottom
      </button>
    </div>
    <div class="panes">
      <div
        ref="topPaneEl"
        v-show="paneVisible('top')"
        class="pane"
        :class="{ placing: library.pendingComponent, wiring: wireFrom !== null }"
        @wheel.prevent="onWheel('top', $event)"
        @mousedown="onMouseDown('top', $event)"
        @mousemove="onPaneMove('top', $event)"
        @mouseleave="onPaneLeave('top')"
      >
        <BoardSide
          :boards="boards"
          :nets="designNets"
          :mirror="false"
          :mirror-axis="view.axisX"
          :view-box="viewBoxFor('top')"
          label="Top side"
          :design-title="workspace.activeDesign?.title ?? ''"
          :ghost="ghost.top"
          :ghost-rotation="ghostRot"
          :wire-preview="wirePreview"
          :highlight-key="ui.hoverNetKey"
          @wire-press="onWirePress"
          @node-drag="onNodeDrag"
          @comp-drag="onCompDrag"
        />
      </div>
      <div
        ref="bottomPaneEl"
        v-show="paneVisible('bottom')"
        class="pane"
        :class="{ placing: library.pendingComponent, wiring: wireFrom !== null }"
        @wheel.prevent="onWheel('bottom', $event)"
        @mousedown="onMouseDown('bottom', $event)"
        @mousemove="onPaneMove('bottom', $event)"
        @mouseleave="onPaneLeave('bottom')"
      >
        <BoardSide
          :boards="boards"
          :nets="designNets"
          :mirror="true"
          :mirror-axis="view.axisX"
          :view-box="viewBoxFor('bottom')"
          label="Bottom side"
          :design-title="workspace.activeDesign?.title ?? ''"
          :ghost="ghost.bottom"
          :ghost-rotation="ghostRot"
          :wire-preview="wirePreview"
          :highlight-key="ui.hoverNetKey"
          @wire-press="onWirePress"
          @node-drag="onNodeDrag"
          @comp-drag="onCompDrag"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.board-workspace {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  user-select: none;
}

/* Epic 11: the side tabs sit above the single visible pane. */
.side-tabs {
  display: flex;
  gap: 2px;
  padding: 4px 6px 0;
  flex-shrink: 0;
}

.side-tabs button {
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-bottom: none;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.6);
  font-size: 11px;
  padding: 4px 16px;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
}

.side-tabs button:hover {
  background: rgba(255, 255, 255, 0.1);
}

.side-tabs button.active {
  background: #3a3a44;
  color: #fff;
  border-color: rgba(255, 255, 255, 0.25);
}

.panes {
  flex: 1;
  display: flex;
  min-height: 0;
  gap: 2px;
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