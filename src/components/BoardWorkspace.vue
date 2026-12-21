<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import BoardSide from './BoardSide.vue'
import { useWorkspaceStore } from '../stores/workspace'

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
const board = computed(() => workspace.activeDesign?.board ?? { height: 27, width: 36 })

// View state per design so switching tabs keeps each design's framing.
const views = reactive<Record<number, View>>({})

function ensureView(): View {
  const id = workspace.activeId ?? -1
  if (!views[id]) {
    // Slightly under 1 so the board body has a margin inside the pane.
    views[id] = { cx: board.value.width / 2, cy: board.value.height / 2, zoom: 0.9 }
  }
  return views[id]
}

const view = computed<View>(ensureView)
watch(() => workspace.activeId, ensureView)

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
})
onBeforeUnmount(() => window.removeEventListener('resize', measure))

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
  const vx = side === 'top' ? v.cx - vw / 2 : board.value.width - 1 - v.cx - vw / 2
  const vy = v.cy - vh / 2
  return `${vx} ${vy} ${vw} ${vh}`
}

function clampView(): void {
  const v = view.value
  v.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom))
  v.cx = Math.min(board.value.width + 10, Math.max(-10, v.cx))
  v.cy = Math.min(board.value.height + 10, Math.max(-10, v.cy))
}

// --- Story 3.4: wheel zoom, anchored at the cursor ---
function onWheel(side: 'top' | 'bottom', event: WheelEvent): void {
  const el = side === 'top' ? topPaneEl.value : bottomPaneEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const px = event.clientX - rect.left
  const py = event.clientY - rect.top
  const ux = unitsPerPixel(side)

  // Physical board point under the cursor before zooming.
  const vx = side === 'top' ? view.value.cx - (board.value.width / view.value.zoom) / 2 : board.value.width - 1 - view.value.cx - (board.value.width / view.value.zoom) / 2
  const vy = view.value.cy - ((board.value.width / view.value.zoom) * sizes[side].h) / sizes[side].w / 2
  let physX = vx + px * ux
  const physY = vy + py * ux
  if (side === 'bottom') physX = board.value.width - 1 - physX

  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  view.value.zoom *= factor
  clampView()

  // Keep that physical point under the cursor after zooming.
  const uxNew = unitsPerPixel(side)
  const vwNew = board.value.width / view.value.zoom
  const vhNew = (vwNew * sizes[side].h) / sizes[side].w
  const vxNew = side === 'top' ? physX - px * uxNew : board.value.width - 1 - physX - px * uxNew
  const vyNew = physY - py * uxNew
  view.value.cx = side === 'top' ? vxNew + vwNew / 2 : board.value.width - 1 - vxNew - vwNew / 2
  view.value.cy = vyNew + vhNew / 2
  clampView()
}

// --- Story 3.5: right-drag pan, mirrored between the panes ---
let drag: { side: 'top' | 'bottom'; x: number; y: number } | null = null

function onMouseDown(side: 'top' | 'bottom', event: MouseEvent): void {
  if (event.button !== 2) return
  event.preventDefault()
  drag = { side, x: event.clientX, y: event.clientY }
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

function onMouseUp(): void {
  drag = null
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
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
      @wheel.prevent="onWheel('top', $event)"
      @mousedown="onMouseDown('top', $event)"
    >
      <BoardSide
        :width="board.width"
        :height="board.height"
        :mirror="false"
        :view-box="viewBoxFor('top')"
        label="Top side"
      />
    </div>
    <div
      ref="bottomPaneEl"
      class="pane"
      @wheel.prevent="onWheel('bottom', $event)"
      @mousedown="onMouseDown('bottom', $event)"
    >
      <BoardSide
        :width="board.width"
        :height="board.height"
        :mirror="true"
        :view-box="viewBoxFor('bottom')"
        label="Bottom side"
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
</style>