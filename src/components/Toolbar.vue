<script setup lang="ts">
import { computed } from 'vue'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { useDesignNets } from '../composables/useDesignNets'
import { WIRE_PALETTE, type WireRouting, type WireSize } from '../model/wire'

/**
 * Left toolbar (Epic 9, Story 9.1): tools along the top — Select, Wire, Nets
 * and Settings — with a list area below showing one section at a time: the
 * active board tool's own settings (wire properties; Select has none), the
 * net list (Story 7.3, moved here from the old right-hand panel), or the
 * settings section (board size, Story 9.4, plus the app preferences that
 * used to live in the PerfDraw menu, Story 8.1). The four buttons light
 * exclusively: picking one clears the others. Opening Nets or Settings also
 * bumps out of wire mode, so board clicks while a list is open don't draw
 * wires.
 */
const ui = useUiStore()
const workspace = useWorkspaceStore()
const { rows, setName } = useDesignNets()

const colors = Object.keys(WIRE_PALETTE)
const sizes: WireSize[] = ['tiny', 'small', 'medium', 'large']
const routings: Array<{ key: WireRouting; label: string }> = [
  { key: 'straight', label: 'Straight' },
  { key: 'manhattan', label: 'Manhattan' },
]

/**
 * Story 9.4 sanity bounds: at least one pad per side, at most 250. The pad
 * grid draws one SVG element per pad, so enormous boards would crawl.
 */
const MIN_BOARD = 1
const MAX_BOARD = 250

const board = computed(() => workspace.activeDesign?.board ?? null)

/** Which tool button is lit — exactly one, at all times. */
const litTool = computed<'select' | 'wire' | 'nets' | 'settings'>(() => {
  if (ui.toolbarPanel === 'nets') return 'nets'
  if (ui.toolbarPanel === 'settings') return 'settings'
  return ui.mode
})

/** Pads to inches at the 0.1" pitch, for the size read-out. */
function inches(pads: number): string {
  return `${(pads / 10).toFixed(1)}"`
}

/** Story 9.4: apply a typed board dimension; refuse nonsense by snapping back. */
function onSizeChange(which: 'width' | 'height', event: Event): void {
  const b = board.value
  if (!b) return
  const input = event.target as HTMLInputElement
  const n = Math.round(Number(input.value))
  if (!Number.isFinite(n) || n < MIN_BOARD) {
    input.value = String(b[which])
    return
  }
  b[which] = Math.min(MAX_BOARD, n)
  input.value = String(b[which])
}

/** Epic 8 (Story 8.3): a pinned wire keeps its net's row highlighted. */
const pinnedNetKey = computed(() => {
  const p = ui.pinned
  if (!p || p.kind !== 'wire') return null
  const row = rows.value.find((r) => r.net.wireIds.includes(p.id))
  return row ? row.key : null
})

function onHighlightChange(event: Event): void {
  ui.setShiftToHighlight((event.target as HTMLInputElement).checked)
}
</script>

<template>
  <div class="toolbar">
    <div class="tools">
      <button
        class="tool"
        :class="{ on: litTool === 'select' }"
        :aria-pressed="litTool === 'select'"
        title="Select tool — click items to pin their highlight (no settings)"
        @click="ui.selectTool('select')"
      >
        Select
      </button>
      <button
        class="tool"
        :class="{ on: litTool === 'wire' }"
        :aria-pressed="litTool === 'wire'"
        title="Wire tool — click pads and pins to draw wires"
        @click="ui.selectTool('wire')"
      >
        Wire
      </button>
      <button
        class="tool"
        :class="{ on: litTool === 'nets' }"
        :aria-pressed="litTool === 'nets'"
        title="Show the net list"
        @click="ui.toggleToolbarPanel('nets')"
      >
        Nets
      </button>
      <button
        class="tool"
        :class="{ on: litTool === 'settings' }"
        :aria-pressed="litTool === 'settings'"
        title="Settings — board size and app preferences"
        @click="ui.toggleToolbarPanel('settings')"
      >
        Settings
      </button>
    </div>

    <div class="panel">
      <!-- Wire properties: the wire tool's own settings (Stories 6.2/6.3). -->
      <template v-if="litTool === 'wire'">
        <div class="group">
          <span class="group-label">Routing</span>
          <button
            v-for="r in routings"
            :key="r.key"
            class="opt"
            :class="{ on: ui.wireRouting === r.key }"
            :aria-pressed="ui.wireRouting === r.key"
            @click="ui.setWireRouting(r.key)"
          >
            {{ r.label }}
          </button>
        </div>

        <div class="group">
          <span class="group-label">Size</span>
          <button
            v-for="s in sizes"
            :key="s"
            class="opt"
            :class="{ on: ui.wireSize === s }"
            :aria-pressed="ui.wireSize === s"
            @click="ui.setWireSize(s)"
          >
            {{ s }}
          </button>
        </div>

        <div class="group">
          <span class="group-label">Colour</span>
          <div class="swatches">
            <button
              v-for="c in colors"
              :key="c"
              class="swatch"
              :class="{ on: ui.wireColor === c }"
              :title="c"
              :aria-label="`Wire colour ${c}`"
              :aria-pressed="ui.wireColor === c"
              :style="{ background: WIRE_PALETTE[c] }"
              @click="ui.setWireColor(c)"
            />
          </div>
        </div>
      </template>

      <!-- Net list (Story 7.3): every net of the active design, renameable
           here; hovering a row highlights the net on both panes. -->
      <template v-else-if="litTool === 'nets'">
        <div class="group">
          <span class="group-label">Nets ({{ rows.length }})</span>
        </div>
        <p v-if="rows.length === 0" class="hint">
          No nets yet. Draw a wire between two points to create one.
        </p>
        <ul v-else class="net-list">
          <li
            v-for="row in rows"
            :key="row.key"
            class="net-row"
            :class="{ active: ui.hoverNetKey === row.key || pinnedNetKey === row.key }"
            @mouseenter="ui.setHoverNetKey(row.key)"
            @mouseleave="ui.setHoverNetKey(null)"
          >
            <input
              class="net-name"
              :value="row.name"
              spellcheck="false"
              aria-label="Net name"
              @change="setName(row.key, ($event.target as HTMLInputElement).value.trim())"
            />
            <span class="net-points">
              <template v-if="row.points.length">{{ row.points.join(' ') }}</template>
              <template v-else>via-only run</template>
            </span>
          </li>
        </ul>
      </template>

      <!-- Settings: board size (Story 9.4) + app preferences (Story 8.1). -->
      <template v-else-if="litTool === 'settings'">
        <template v-if="board">
          <div class="group">
            <span class="group-label">Width</span>
            <input
              class="size-input"
              type="number"
              :min="MIN_BOARD"
              :max="MAX_BOARD"
              :value="board.width"
              :title="`${board.width} pads = ${inches(board.width)}`"
              @change="onSizeChange('width', $event)"
            />
          </div>
          <div class="group">
            <span class="group-label">Height</span>
            <input
              class="size-input"
              type="number"
              :min="MIN_BOARD"
              :max="MAX_BOARD"
              :value="board.height"
              :title="`${board.height} pads = ${inches(board.height)}`"
              @change="onSizeChange('height', $event)"
            />
          </div>
          <p class="hint">{{ inches(board.width) }} × {{ inches(board.height) }} · 0.1" pitch</p>
        </template>

        <div class="group">
          <span class="group-label">Appearance</span>
          <label class="check">
            <input type="checkbox" :checked="ui.shiftToHighlight" @change="onHighlightChange" />
            Shift to highlight
          </label>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  width: 144px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 6px;
  background: #26262e;
  border-right: 1px solid rgba(0, 0, 0, 0.25);
  font-size: 12px;
  user-select: none;
}

/* The four tool buttons: a single full-width column, lit exclusively
   (Story 9.1). */
.tools {
  display: grid;
  grid-template-columns: 1fr;
  gap: 4px;
}

.tool {
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  padding: 5px 4px;
  cursor: pointer;
}

.tool:hover {
  background: rgba(255, 255, 255, 0.1);
}

.tool.on {
  background: rgba(120, 150, 255, 0.35);
  color: #fff;
}

/* The list area below the tools: one section at a time, scrollable. */
.panel {
  margin-top: 6px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.group-label {
  color: rgba(255, 255, 255, 0.5);
  font-size: 11px;
}

.opt {
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  padding: 3px 4px;
  cursor: pointer;
}

.opt:hover {
  background: rgba(255, 255, 255, 0.1);
}

.opt.on {
  background: rgba(120, 150, 255, 0.35);
  color: #fff;
}

.swatches {
  display: grid;
  grid-template-columns: repeat(4, 20px);
  gap: 5px;
  justify-content: center;
}

.swatch {
  width: 20px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 3px;
  cursor: pointer;
}

.swatch:hover {
  outline: 1px solid rgba(255, 255, 255, 0.6);
}

.swatch.on {
  outline: 2px solid #fff;
  outline-offset: 1px;
}

/* Net list rows (Story 7.3), compacted for the toolbar width. */
.net-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.net-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border-radius: 5px;
  border: 1px solid transparent;
}

.net-row.active {
  background: rgba(120, 150, 255, 0.18);
  border-color: rgba(120, 150, 255, 0.5);
}

.net-name {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 11px;
  padding: 3px 5px;
}

.net-name:focus {
  outline: 1px solid rgba(255, 255, 255, 0.4);
}

.net-points {
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  padding: 0 2px;
  word-break: break-all;
}

.size-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.25);
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  padding: 3px 5px;
}

.check {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 11px;
  cursor: pointer;
}

.check input {
  accent-color: #7896ff;
}

.hint {
  margin: 0;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  line-height: 1.5;
}
</style>