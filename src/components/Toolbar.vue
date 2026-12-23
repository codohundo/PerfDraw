<script setup lang="ts">
import { computed } from 'vue'
import CompList from './CompList.vue'
import NetList from './NetList.vue'
import { useHistoryStore } from '../stores/history'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { WIRE_PALETTE, type ManhattanBend, type WireRouting, type WireSize } from '../model/wire'

/**
 * Left toolbar (Epic 9, Story 9.1): three exclusive states — Select, Wire
 * and Settings — with a list area below showing the active state's own
 * settings: wire properties for the wire tool, board size plus app
 * preferences (Story 9.4/8.1) for Settings, the pinned wire's properties
 * (Story 8.8) for Select, nothing otherwise. The net list (Story 7.3) sits
 * at the bottom of this toolbar, always visible and taking about a third of
 * its height. Settings bumps out of wire mode, so board clicks while
 * settings are open don't draw wires.
 */
const ui = useUiStore()
const workspace = useWorkspaceStore()

/** Capitalize a wire size for display ("tiny" → "Tiny"). */
function sizeLabel(s: WireSize): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const colors = Object.keys(WIRE_PALETTE)
const sizes: WireSize[] = ['tiny', 'small', 'medium', 'large']
const routings: Array<{ key: WireRouting; label: string }> = [
  { key: 'straight', label: 'Straight' },
  { key: 'manhattan', label: 'Manhattan' },
]
const bends: Array<{ key: ManhattanBend; label: string }> = [
  { key: 'hv', label: 'Horiz first' },
  { key: 'vh', label: 'Vert first' },
]

/**
 * Story 8.8: when a wire is pinned (select mode), the list area shows that
 * wire's properties — changing one edits the selected wire and redraws it
 * immediately. With a multi-selection (Story 8.4) it shows the first wire in
 * the selection; null when no wire is pinned.
 */
const pinnedWire = computed(() => {
  const p = ui.pinned.find((s) => s.kind === 'wire')
  if (!p) return null
  return workspace.activeDesign?.wires.find((w) => w.id === p.id) ?? null
})

/** Routing/bend changes re-derive the bend, dropping an explicit bend point. */
function setSelRouting(r: WireRouting): void {
  const w = pinnedWire.value
  if (!w) return
  w.routing = r
  delete w.mid
}

function setSelBend(b: ManhattanBend): void {
  const w = pinnedWire.value
  if (!w) return
  w.bend = b
  delete w.mid
}

function setSelSize(s: WireSize): void {
  const w = pinnedWire.value
  if (!w) return
  w.size = s
}

function setSelColor(c: string): void {
  const w = pinnedWire.value
  if (!w) return
  w.color = c
}

/**
 * Story 9.4 sanity bounds: at least one pad per side, at most 250. The pad
 * grid draws one SVG element per pad, so enormous boards would crawl.
 */
const MIN_BOARD = 1
const MAX_BOARD = 250

const board = computed(() => workspace.activeDesign?.board ?? null)

/** Which state button is lit — exactly one, at all times. */
const litTool = computed<'select' | 'wire' | 'settings'>(() => {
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
  const design = workspace.activeDesign
  if (!b || !design) return
  const input = event.target as HTMLInputElement
  const n = Math.round(Number(input.value))
  if (!Number.isFinite(n) || n < MIN_BOARD) {
    input.value = String(b[which])
    return
  }
  const next = Math.min(MAX_BOARD, n)
  // Story 2.2: a resize that changes nothing records nothing; a real one is
  // a single undo entry.
  if (next !== b[which]) useHistoryStore().record(design)
  b[which] = next
  input.value = String(b[which])
}

function onHighlightChange(event: Event): void {
  ui.setShiftToHighlight((event.target as HTMLInputElement).checked)
}

/** Story 1.3: rebind a shortcut; the input snaps back if the pick is invalid. */
const shortcutRows: Array<{ key: 'select' | 'wire' | 'delete' | 'rotate'; label: string }> = [
  { key: 'select', label: 'Select' },
  { key: 'wire', label: 'Wire' },
  { key: 'delete', label: 'Delete' },
  { key: 'rotate', label: 'Rotate/flip' },
]

function onShortcutChange(which: 'select' | 'wire' | 'delete' | 'rotate', event: Event): void {
  const input = event.target as HTMLInputElement
  ui.setShortcut(which, input.value)
  input.value = ui.shortcuts[which]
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
        :class="{ on: litTool === 'settings' }"
        :aria-pressed="litTool === 'settings'"
        title="Settings — board size and app preferences"
        @click="ui.openSettings()"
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
            {{ sizeLabel(s) }}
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

      <!-- Story 8.8: the pinned wire's own properties — editing here edits
           the selected wire itself and redraws it immediately. -->
      <template v-else-if="pinnedWire">
        <div class="group">
          <span class="group-label">Routing</span>
          <button
            v-for="r in routings"
            :key="r.key"
            class="opt"
            :class="{ on: pinnedWire.routing === r.key }"
            :aria-pressed="pinnedWire.routing === r.key"
            @click="setSelRouting(r.key)"
          >
            {{ r.label }}
          </button>
        </div>

        <div v-if="pinnedWire.routing === 'manhattan'" class="group">
          <span class="group-label">Bend order</span>
          <button
            v-for="b in bends"
            :key="b.key"
            class="opt"
            :class="{ on: (pinnedWire.bend ?? 'hv') === b.key }"
            :aria-pressed="(pinnedWire.bend ?? 'hv') === b.key"
            @click="setSelBend(b.key)"
          >
            {{ b.label }}
          </button>
        </div>

        <div class="group">
          <span class="group-label">Size</span>
          <button
            v-for="s in sizes"
            :key="s"
            class="opt"
            :class="{ on: pinnedWire.size === s }"
            :aria-pressed="pinnedWire.size === s"
            @click="setSelSize(s)"
          >
            {{ sizeLabel(s) }}
          </button>
        </div>

        <div class="group">
          <span class="group-label">Colour</span>
          <div class="swatches">
            <button
              v-for="c in colors"
              :key="c"
              class="swatch"
              :class="{ on: pinnedWire.color === c }"
              :title="c"
              :aria-label="`Wire colour ${c}`"
              :aria-pressed="pinnedWire.color === c"
              :style="{ background: WIRE_PALETTE[c] }"
              @click="setSelColor(c)"
            />
          </div>
        </div>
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

        <!-- Story 1.3: configurable single-key shortcuts. -->
        <div class="group">
          <span class="group-label">Shortcuts</span>
          <div v-for="row in shortcutRows" :key="row.key" class="shortcut-row">
            <span class="shortcut-label">{{ row.label }}</span>
            <input
              class="size-input shortcut-input"
              type="text"
              maxlength="1"
              :value="ui.shortcuts[row.key]"
              :aria-label="`${row.label} shortcut key`"
              @change="onShortcutChange(row.key, $event)"
            />
          </div>
        </div>
      </template>
    </div>

    <!-- Component list (Story 9.5) above the net list (Story 7.3): both
         always visible in the strip at the bottom of the toolbar. -->
    <CompList />
    <NetList />
  </div>
</template>

<style scoped>
.toolbar {
  width: 173px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 6px;
  background: #26262e;
  border-right: 1px solid rgba(0, 0, 0, 0.25);
  font-size: 12px;
  user-select: none;
}

/* The three state buttons: a single full-width column, lit exclusively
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

/* Story 1.3: one row per shortcut — label left, single-key input right. */
.shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 4px;
}

.shortcut-label {
  color: rgba(255, 255, 255, 0.85);
  font-size: 11px;
}

.shortcut-input {
  width: 28px;
  text-align: center;
  text-transform: lowercase;
}
</style>