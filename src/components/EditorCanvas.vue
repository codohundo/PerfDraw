<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useEditorStore } from '../stores/editor'

/**
 * Epic 10 — the component editor's canvas (Stories 10.1/10.2/10.3).
 *
 * One user unit = one 0.1" pad pitch, the same frame the board places parts
 * in (origin at the reference pin). The pin tool (10.2) places and names
 * pins on the grid; the outline tool (10.3) builds the body polygon vertex
 * by vertex. Clicking empty grid places/moves with the active tool; clicking
 * an existing pin/vertex selects it; dragging a selected one moves it;
 * Delete removes the selection. The view is pannable (drag empty space in
 * select... no tool has select — pan with middle-drag or the space-less
 * default: plain drag on empty grid places, so panning uses the wheel and
 * the middle button) and zoomable (Ctrl+wheel, like the board).
 */
const editor = useEditorStore()

/** Canvas extent in grid units — the drawable area around the origin. */
const EXTENT = 40

/** View state: centre of the view in grid coords + zoom (units per screen px scale). */
const view = ref({ cx: 0, cy: 0, zoom: 22 })

const svgEl = ref<SVGSVGElement | null>(null)

/** Tracked element size so the viewBox recomputes on window/panel resize. */
const size = ref({ w: 600, h: 400 })
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  const el = svgEl.value
  if (!el) return
  const update = (): void => {
    size.value = { w: el.clientWidth || 600, h: el.clientHeight || 400 }
  }
  update()
  resizeObserver = new ResizeObserver(update)
  resizeObserver.observe(el)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

/** Screen point → snapped grid coordinates. */
function pointFromEvent(event: MouseEvent | WheelEvent): { x: number; y: number } | null {
  const svg = svgEl.value
  const ctm = svg?.getScreenCTM()
  if (!svg || !ctm) return null
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
  return { x: Math.round(p.x), y: Math.round(p.y) }
}

const viewBox = computed(() => {
  const { cx, cy, zoom } = view.value
  const w = size.value.w / zoom
  const h = size.value.h / zoom
  return `${cx - w / 2} ${cy - h / 2} ${w} ${h}`
})

// --- Interaction ---

type DragKind = 'pan' | 'pin' | 'point' | null
let drag: { kind: DragKind; index: number; startX: number; startY: number; moved: boolean } = {
  kind: null,
  index: -1,
  startX: 0,
  startY: 0,
  moved: false,
}

function onCanvasDown(event: MouseEvent): void {
  if (event.button === 1) {
    // Middle button: pan.
    drag = { kind: 'pan', index: -1, startX: event.clientX, startY: event.clientY, moved: false }
    event.preventDefault()
    return
  }
  if (event.button !== 0) return
  const grid = pointFromEvent(event)
  if (!grid) return

  // Click on an existing pin/vertex of the ACTIVE tool selects it; otherwise
  // the empty-grid action of the tool runs.
  if (editor.tool === 'pin') {
    const hit = editor.draft.pins.findIndex((p) => p.x === grid.x && p.y === grid.y)
    if (hit !== -1) {
      editor.selectPin(hit)
      drag = { kind: 'pin', index: hit, startX: event.clientX, startY: event.clientY, moved: false }
      return
    }
    editor.addPin(grid.x, grid.y)
    return
  }

  const hit = editor.draft.outline.findIndex((p) => p.x === grid.x && p.y === grid.y)
  if (hit !== -1) {
    editor.selectPoint(hit)
    drag = { kind: 'point', index: hit, startX: event.clientX, startY: event.clientY, moved: false }
    return
  }
  editor.addPoint(grid.x, grid.y)
}

function onCanvasMove(event: MouseEvent): void {
  if (!drag.kind) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
  if (!drag.moved) return

  if (drag.kind === 'pan') {
    const zoom = view.value.zoom
    view.value.cx -= dx / zoom
    view.value.cy -= dy / zoom
    drag.startX = event.clientX
    drag.startY = event.clientY
    return
  }

  const grid = pointFromEvent(event)
  if (!grid) return
  if (drag.kind === 'pin') editor.movePin(drag.index, grid.x, grid.y)
  else editor.movePoint(drag.index, grid.x, grid.y)
}

function onCanvasUp(): void {
  drag = { kind: null, index: -1, startX: 0, startY: 0, moved: false }
}

function onWheel(event: WheelEvent): void {
  if (!event.ctrlKey) return
  event.preventDefault()
  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  view.value.zoom = Math.min(80, Math.max(6, view.value.zoom * factor))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Delete' || event.key === 'Backspace') {
    // Never eat Delete while typing in a properties field.
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (editor.selectedPin !== -1) editor.removePin(editor.selectedPin)
    else if (editor.selectedPoint !== -1) editor.removePoint(editor.selectedPoint)
    event.preventDefault()
  } else if (event.key === 'Escape') {
    editor.clearSelection()
  }
}

// --- Drawing data ---

const gridLines = computed(() => {
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number; major: boolean }> = []
  for (let i = -EXTENT; i <= EXTENT; i++) {
    const major = i % 5 === 0
    lines.push({ x1: i, y1: -EXTENT, x2: i, y2: EXTENT, major })
    lines.push({ x1: -EXTENT, y1: i, x2: EXTENT, y2: i, major })
  }
  return lines
})

const outlinePoints = computed(() => editor.draft.outline.map((p) => `${p.x},${p.y}`).join(' '))
</script>

<template>
  <div class="canvas-wrap">
    <svg
      ref="svgEl"
      class="canvas"
      :viewBox="viewBox"
      @mousedown="onCanvasDown"
      @mousemove="onCanvasMove"
      @mouseup="onCanvasUp"
      @mouseleave="onCanvasUp"
      @wheel="onWheel"
      @keydown="onKeydown"
      tabindex="0"
    >
      <!-- Grid: every 0.1" line, major every 0.5" -->
      <g class="grid">
        <line
          v-for="(l, i) in gridLines"
          :key="i"
          :x1="l.x1"
          :y1="l.y1"
          :x2="l.x2"
          :y2="l.y2"
          :class="l.major ? 'major' : 'minor'"
        />
      </g>

      <!-- Axes through the origin (the reference pin) -->
      <line class="axis" :x1="-EXTENT" y1="0" :x2="EXTENT" y2="0" />
      <line class="axis" x1="0" :y1="-EXTENT" x2="0" :y2="EXTENT" />

      <!-- Outline (Story 10.3) -->
      <polyline
        v-if="editor.draft.outline.length > 1"
        :points="outlinePoints"
        class="outline-line"
        fill="none"
      />
      <polygon
        v-if="editor.draft.outline.length >= 3"
        :points="outlinePoints"
        class="outline-fill"
      />
      <g
        v-for="(p, i) in editor.draft.outline"
        :key="`pt${i}`"
        class="vertex"
        :class="{ selected: editor.selectedPoint === i }"
      >
        <circle :cx="p.x" :cy="p.y" r="0.28" />
      </g>

      <!-- Pins (Story 10.2) -->
      <g v-for="(p, i) in editor.draft.pins" :key="`pin${i}`" class="pin">
        <circle
          :cx="p.x"
          :cy="p.y"
          r="0.34"
          class="pin-dot"
          :class="{ selected: editor.selectedPin === i }"
        />
        <text :x="p.x + 0.55" :y="p.y - 0.35" class="pin-label">
          {{ p.number }}{{ p.name ? ` ${p.name}` : '' }}
        </text>
      </g>

      <!-- Origin marker -->
      <circle cx="0" cy="0" r="0.18" class="origin" />
    </svg>

    <div class="hint">
      {{
        editor.tool === 'pin'
          ? 'Pin tool: click the grid to place a pin, click a pin to select, drag to move, Delete removes.'
          : 'Outline tool: click the grid to add outline points, click a point to select, drag to move, Delete removes.'
      }}
      Middle-drag pans · Ctrl+wheel zooms
    </div>
  </div>
</template>

<style scoped>
.canvas-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.canvas {
  flex: 1;
  min-height: 0;
  background: #17171c;
  border-radius: 6px;
  outline: none;
  cursor: crosshair;
}

.canvas:focus-visible {
  box-shadow: 0 0 0 1px rgba(120, 160, 255, 0.5);
}

.grid line.minor {
  stroke: rgba(255, 255, 255, 0.06);
  stroke-width: 0.02;
}

.grid line.major {
  stroke: rgba(255, 255, 255, 0.13);
  stroke-width: 0.03;
}

.axis {
  stroke: rgba(120, 160, 255, 0.35);
  stroke-width: 0.05;
}

.origin {
  fill: rgba(120, 160, 255, 0.8);
}

.outline-fill {
  fill: rgba(120, 200, 120, 0.12);
  stroke: none;
}

.outline-line {
  stroke: #7cc47c;
  stroke-width: 0.09;
  stroke-linejoin: round;
}

.vertex circle {
  fill: #2b2b33;
  stroke: #7cc47c;
  stroke-width: 0.08;
}

.vertex.selected circle {
  fill: #7cc47c;
}

.pin-dot {
  fill: #d9a441;
  stroke: #17171c;
  stroke-width: 0.06;
}

.pin-dot.selected {
  fill: #ffd479;
  stroke: #fff;
  stroke-width: 0.09;
}

.pin-label {
  fill: rgba(255, 255, 255, 0.85);
  font-size: 0.62px;
  font-family: inherit;
  user-select: none;
}

.hint {
  padding: 4px 2px 0;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
}
</style>