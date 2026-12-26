<script setup lang="ts">
import { computed } from 'vue'
import CompList from './CompList.vue'
import NetList from './NetList.vue'
import { useDesignEdits } from '../composables/useDesignEdits'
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

/**
 * Story 12.2: real-board presets. The pad counts are the accurate numbers,
 * taken from measuring physical boards — the quoted physical sizes include a
 * border whose width differs between boards, so the presets store pad counts
 * only. The list is extensible: more boards are entries, not new stories.
 */
const BOARD_PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: '6" × 4" — 56 × 36 pads', width: 56, height: 36 },
  { label: '4" × 3" — 36 × 26 pads', width: 36, height: 26 },
  { label: '30 cm × 20 cm — 114 × 77 pads', width: 114, height: 77 },
]

/**
 * Apply the picked preset as one undo entry (like the size inputs). The
 * select resets to its placeholder afterwards — a preset is an action, not a
 * standing value, since the board can be edited away from it. Works while
 * the size is locked: the lock guards automatic growth, not explicit resizes.
 */
function onPresetChange(event: Event): void {
  const input = event.target as HTMLSelectElement
  const preset = BOARD_PRESETS.find((p) => p.label === input.value)
  input.value = ''
  const b = board.value
  const design = workspace.activeDesign
  if (!preset || !b || !design) return
  const width = Math.min(MAX_BOARD, preset.width)
  const height = Math.min(MAX_BOARD, preset.height)
  if (width === b.width && height === b.height) return
  useHistoryStore().record(design)
  b.width = width
  b.height = height
}

// Story 9.6: board trimming lives with the board-size inputs.
const edits = useDesignEdits()

/**
 * Which trims are currently possible — drives the buttons' disabled state, so
 * a side trim is only offered while its edge pad row/column is unused and
 * "Shrink to fit" only while the board is not already tight around the
 * design's bounding box.
 */
const trimState = computed(() => {
  const design = workspace.activeDesign
  if (!design) {
    return {
      addLeft: false, addRight: false, addTop: false, addBottom: false,
      left: false, right: false, top: false, bottom: false, fit: false,
    }
  }
  const b = design.board
  const box = edits.usedBounds(design)
  return {
    // Growing is always allowed short of the sanity bound (same cap the
    // size inputs use); removing is refused on an edge in use.
    addLeft: b.width < MAX_BOARD,
    addRight: b.width < MAX_BOARD,
    addTop: b.height < MAX_BOARD,
    addBottom: b.height < MAX_BOARD,
    left: b.width > 1 && (!box || box.minX > b.originX),
    right: b.width > 1 && (!box || box.maxX < b.originX + b.width - 1),
    top: b.height > 1 && (!box || box.minY > b.originY),
    bottom: b.height > 1 && (!box || box.maxY < b.originY + b.height - 1),
    fit:
      !!box &&
      !(
        b.originX === box.minX &&
        b.originY === box.minY &&
        b.width === box.maxX - box.minX + 1 &&
        b.height === box.maxY - box.minY + 1
      ),
  }
})

/** Which state button is lit — exactly one, at all times. */
const litTool = computed<'select' | 'wire' | 'settings'>(() => {
  if (ui.toolbarPanel === 'settings') return 'settings'
  return ui.mode
})

/** Pads to inches at the board's pitch (Story 12.4), for the size read-out. */
function inches(pads: number): string {
  const pitch = board.value?.pitch ?? 0.1
  return `${+(pads * pitch).toFixed(2)}"`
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

/** Story 12.1: the size lock is per design — it rides the board into saves. */
function onLockSizeChange(event: Event): void {
  const b = board.value
  if (b) b.lockSize = (event.target as HTMLInputElement).checked
}

/** Story 12.5: which sides of the board carry pads; per design, saved with it. */
function onPadsChange(side: 'padsTop' | 'padsBottom', event: Event): void {
  const b = board.value
  if (b) b[side] = (event.target as HTMLInputElement).checked
}

/** Story 12.5 follow-up: master toggle for rendering the pad holes; per design. */
function onShowHolesChange(event: Event): void {
  const b = board.value
  if (b) b.showHoles = (event.target as HTMLInputElement).checked
}

/**
 * Story 12.4: the board's hole spacing in inches. Geometry stays in pad
 * pitches, so this drives the physical read-outs and records what grid the
 * board really is — no history entry, like the borders. Nonsense snaps back.
 */
const MIN_PITCH = 0.01
const MAX_PITCH = 1

function onPitchChange(event: Event): void {
  const b = board.value
  if (!b) return
  const input = event.target as HTMLInputElement
  const n = Number(input.value)
  if (!Number.isFinite(n) || n < MIN_PITCH) {
    input.value = String(b.pitch)
    return
  }
  b.pitch = Math.min(MAX_PITCH, n)
  input.value = String(b.pitch)
}

/**
 * Story 12.3: the borders are the drawn margins around the pad field, in pad
 * pitches, one per side — rendering only, so no history entry. Nonsense
 * snaps back.
 */
const MIN_BORDER = 0
const MAX_BORDER = 10

function onBorderChange(side: 'top' | 'right' | 'bottom' | 'left', event: Event): void {
  const b = board.value
  if (!b) return
  const input = event.target as HTMLInputElement
  const n = Number(input.value)
  if (!Number.isFinite(n) || n < MIN_BORDER) {
    input.value = String(b.border[side])
    return
  }
  b.border[side] = Math.min(MAX_BORDER, n)
  input.value = String(b.border[side])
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

/**
 * The board-label checkboxes: each label field on the board — the instance
 * reference designator, the part name along the bottom edge, pin numbers,
 * and pin names beside them — can be turned off independently. Both panes
 * redraw immediately and the choice persists.
 */
const labelRows: Array<{ key: 'refs' | 'partNames' | 'pinNumbers' | 'pinNames'; label: string }> = [
  { key: 'refs', label: 'Reference designators' },
  { key: 'partNames', label: 'Part names' },
  { key: 'pinNumbers', label: 'Pin numbers' },
  { key: 'pinNames', label: 'Pin names' },
]

function onLabelChange(key: 'refs' | 'partNames' | 'pinNumbers' | 'pinNames', event: Event): void {
  ui.setLabelVisible(key, (event.target as HTMLInputElement).checked)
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
          <p class="hint">{{ inches(board.width) }} × {{ inches(board.height) }} · {{ board.pitch }}" pitch</p>

          <!-- Story 12.4: the board's hole spacing input is HIDDEN for now
               (user decision) — the plumbing stays: pitch is saved with the
               design, defaults to 0.1", and drives the read-outs above. The
               input returns with the pitch work (Stories 12.10/12.11). -->

          <!-- Story 12.2: real-board presets — pick one, the board resizes. -->
          <div class="group">
            <span class="group-label">Preset</span>
            <select
              class="size-input preset-input"
              title="Start from a real board: the preset sets the board size in pads"
              @change="onPresetChange"
            >
              <option value="">Choose a board preset…</option>
              <option v-for="p in BOARD_PRESETS" :key="p.label" :value="p.label">
                {{ p.label }}
              </option>
            </select>
          </div>

          <!-- Story 12.3: the drawn margin around the pad field, in pad
               pitches, one box per side — arranged in the same 3×3 diamond
               as the resize arrows: top above, left/right in the middle
               row, bottom below. Rendering only — pads, snapping and
               auto-expansion are unaffected. -->
          <div class="group">
            <span class="group-label">Borders</span>
            <div class="border-grid">
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="board.border.top"
                title="Top border, in pad pitches"
                @change="onBorderChange('top', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="board.border.left"
                title="Left border, in pad pitches"
                @change="onBorderChange('left', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="board.border.right"
                title="Right border, in pad pitches"
                @change="onBorderChange('right', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="board.border.bottom"
                title="Bottom border, in pad pitches"
                @change="onBorderChange('bottom', $event)"
              />
              <span></span>
            </div>
          </div>

          <!-- Story 12.5 follow-up: master toggle for the BLACK drill holes
               (the dark dots), on both sides. The golden pad rings are a
               separate thing, controlled per side by the Pads boxes below. -->
          <label
            class="check"
            title="Render the black drill holes on both sides. Uncheck to hide them everywhere — the golden pads stay, filled in where they are on"
          >
            <input type="checkbox" :checked="board.showHoles" @change="onShowHolesChange" />
            Render holes
          </label>

          <!-- Story 12.5: which sides carry the GOLDEN pads (the copper
               rings) — this also decides where parts may be placed. The black
               holes are governed separately by the "Render holes" toggle
               above. -->
          <div class="group">
            <span class="group-label">Pads</span>
            <label class="check">
              <input
                type="checkbox"
                :checked="board.padsTop"
                @change="onPadsChange('padsTop', $event)"
              />
              Top side
            </label>
            <label class="check">
              <input
                type="checkbox"
                :checked="board.padsBottom"
                @change="onPadsChange('padsBottom', $event)"
              />
              Bottom side
            </label>
          </div>

          <!-- Story 12.1: freeze the board at its current size — placing a
               component off an edge no longer auto-expands the board; the
               component just hangs off the edge. Explicit resizes still apply. -->
          <label
            class="check"
            title="Freeze the board at its current size: placing a component off an edge no longer grows the board — the component just hangs off the edge"
          >
            <input type="checkbox" :checked="board.lockSize" @change="onLockSizeChange" />
            Lock size
          </label>

          <!-- Story 9.6: resizing — per side, an outward arrow adds one pad
               row/column to that side and an inward arrow removes one (only
               while that edge is unused); "Shrink to fit" snaps all four
               edges to the design's bounding box. Each press is one undo
               entry. -->
          <div class="group">
            <span class="group-label">Resize</span>
            <div class="resize-grid">
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.addTop"
                  title="Add one pad row to the top"
                  @click="edits.growSide('top')"
                >
                  ▴
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.top"
                  title="Remove one unused pad row from the top"
                  @click="edits.trimSide('top')"
                >
                  ▾
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.addLeft"
                  title="Add one pad column to the left"
                  @click="edits.growSide('left')"
                >
                  ◂
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.left"
                  title="Remove one unused pad column from the left"
                  @click="edits.trimSide('left')"
                >
                  ▸
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.right"
                  title="Remove one unused pad column from the right"
                  @click="edits.trimSide('right')"
                >
                  ◂
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.addRight"
                  title="Add one pad column to the right"
                  @click="edits.growSide('right')"
                >
                  ▸
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.addBottom"
                  title="Add one pad row to the bottom"
                  @click="edits.growSide('bottom')"
                >
                  ▾
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimState.bottom"
                  title="Remove one unused pad row from the bottom"
                  @click="edits.trimSide('bottom')"
                >
                  ▴
                </button>
              </div>
              <span></span>
            </div>
            <button
              class="opt trim-fit"
              :disabled="!trimState.fit"
              title="Shrink the board until the design sits flush with all four edges"
              @click="edits.trimToFit()"
            >
              Shrink to fit
            </button>
          </div>
        </template>

        <div class="group">
          <span class="group-label">Appearance</span>
          <label class="check">
            <input type="checkbox" :checked="ui.shiftToHighlight" @change="onHighlightChange" />
            Shift to highlight
          </label>
        </div>

        <!-- Board labels: one checkbox per label field drawn on the panes. -->
        <div class="group">
          <span class="group-label">Labels</span>
          <label v-for="row in labelRows" :key="row.key" class="check">
            <input
              type="checkbox"
              :checked="ui.labels[row.key]"
              @change="onLabelChange(row.key, $event)"
            />
            {{ row.label }}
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

/* Story 9.6: the resize arrows sit in a 3×3 diamond as per-side pairs —
   outward arrow adds a pad, inward arrow removes one. Small and compact. */
.resize-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 3px;
}

.resize-pair {
  display: flex;
  gap: 2px;
}

.resize-btn {
  flex: 1;
  padding: 2px 0;
  font-size: 9px;
  line-height: 1.2;
}

/* Story 12.3: the four border boxes sit in the same 3×3 diamond as the
   resize arrows — top above, left/right in the middle, bottom below. */
.border-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 3px;
}

.border-input {
  padding: 2px 3px;
  font-size: 10px;
}

.trim-fit {
  width: 100%;
  margin-top: 4px;
}

.opt:disabled {
  opacity: 0.35;
  cursor: default;
}

.opt:disabled:hover {
  background: none;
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

/* Story 12.2: the preset select reuses .size-input's chrome. */
.preset-input {
  appearance: auto;
}

.preset-input option {
  background: #2b2b33;
  color: rgba(255, 255, 255, 0.85);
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