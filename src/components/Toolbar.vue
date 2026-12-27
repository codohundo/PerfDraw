<script setup lang="ts">
import { computed, ref } from 'vue'
import CompList from './CompList.vue'
import NetList from './NetList.vue'
import { useDesignEdits } from '../composables/useDesignEdits'
import { useHistoryStore } from '../stores/history'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { WIRE_PALETTE, type ManhattanBend, type WireRouting, type WireSize } from '../model/wire'
import { boardTemplates, isBreadboard, type BoardTemplate } from '../model/boardTemplates'
import { rectOverlapsBoards, type BoardState } from '../stores/board'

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
  // Story 12.6: the pinned wire may live on any board.
  return workspace.activeDesign?.boards.flatMap((b) => b.wires).find((w) => w.id === p.id) ?? null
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

/**
 * Story 12.7: the settings section carries one block per board, in board
 * order — each block edits that board only. The first board's name field
 * stays hidden (the design name already shows on the tab); the other boards'
 * blocks carry it, and every block except the last board's can be deleted.
 */
const boards = computed<BoardState[]>(() => workspace.activeDesign?.boards ?? [])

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

type PresetOption =
  | { kind: 'perfboard'; label: string; width: number; height: number }
  | { kind: 'breadboard'; label: string; template: BoardTemplate }

/**
 * Story 12.8: the preset dropdown's options — the perfboard sizes first, then
 * the breadboard templates. A perfboard entry resizes the rectangle (and
 * clears any breadboard template back to plain); a breadboard entry switches
 * the board onto that template, a layout change big enough to confirm.
 */
const PRESET_OPTIONS: PresetOption[] = [
  ...BOARD_PRESETS.map((p) => ({ kind: 'perfboard' as const, ...p })),
  ...boardTemplates().map((t) => ({ kind: 'breadboard' as const, label: t.label, template: t })),
]

/**
 * Story 12.8: the breadboard preset awaiting confirmation, and the confirm
 * dialog's "Clear board" choice (checked by default — a perfboard layout does
 * not map onto a breadboard's strips, so clearing is the safe default).
 * Story 12.7: the pick is per board — the settings block that chose it is
 * remembered alongside the template.
 */
const pendingBreadboard = ref<{ template: BoardTemplate; board: BoardState } | null>(null)
const clearBoard = ref(true)

/**
 * Story 12.6: whether the pending breadboard would land on a neighbouring
 * board's pad field. The breadboard takes the template's size at the
 * origin — (0, 0) for the first board, the kept origin for a stacked one —
 * and boards never overlap, so the dialog warns and refuses the switch.
 */
const breadboardBlocked = computed(() => {
  const pending = pendingBreadboard.value
  const design = workspace.activeDesign
  if (!pending || !design) return false
  const { template, board: b } = pending
  const oX = design.boards[0] === b ? 0 : b.originX
  const oY = design.boards[0] === b ? 0 : b.originY
  return rectOverlapsBoards(design.boards, b, oX, oY, template.width, template.height) !== null
})

/**
 * Story 12.7: the board awaiting delete confirmation. Deleting removes the
 * board with its components and wires (and any wire on another board ending
 * on its pads); the dialog is the established confirm pattern.
 */
const pendingDelete = ref<BoardState | null>(null)

function confirmDelete(): void {
  const b = pendingDelete.value
  pendingDelete.value = null
  if (b) edits.deleteBoard(b)
}

/**
 * Apply the picked preset as one undo entry (like the size inputs). The
 * select resets to its placeholder afterwards — a preset is an action, not a
 * standing value, since the board can be edited away from it. Works while
 * the size is locked: the lock guards automatic growth, not explicit resizes.
 *
 * Story 12.8: a breadboard entry does not apply directly — it opens the
 * confirm dialog, because the board's whole pad layout changes. A perfboard
 * entry still resizes immediately and clears any breadboard template, so the
 * board goes back to the plain pad rectangle.
 */
function onPresetChange(b: BoardState, event: Event): void {
  const input = event.target as HTMLSelectElement
  const option = PRESET_OPTIONS.find((p) => p.label === input.value)
  input.value = ''
  if (!option) return
  if (option.kind === 'breadboard') {
    pendingBreadboard.value = { template: option.template, board: b }
    clearBoard.value = true
    return
  }
  const design = workspace.activeDesign
  if (!design) return
  const width = Math.min(MAX_BOARD, option.width)
  const height = Math.min(MAX_BOARD, option.height)
  if (width === b.width && height === b.height && b.template === '') return
  // Story 12.6: a preset that would land on a neighbouring board's pad
  // field is refused — boards never overlap.
  if (rectOverlapsBoards(design.boards, b, b.originX, b.originY, width, height)) return
  useHistoryStore().record(design)
  b.template = ''
  b.width = width
  b.height = height
}

/**
 * Story 12.8: confirm the switch to the pending breadboard — one undo entry
 * for the whole change. The board takes the template's size at the origin;
 * with "Clear board" checked (the default) the parts and wires go too. A
 * breadboard is worked one side at a time, so the view also drops to the
 * single-pane view (session state, like any view switch — not part of the
 * undo entry).
 */
function applyBreadboard(): void {
  const pending = pendingBreadboard.value
  pendingBreadboard.value = null
  const design = workspace.activeDesign
  if (!pending || !design) return
  const { template, board: b } = pending
  // Story 12.6: the switch is refused when the breadboard would land on a
  // neighbouring board's pad field — the dialog warns before this point.
  const oX = design.boards[0] === b ? 0 : b.originX
  const oY = design.boards[0] === b ? 0 : b.originY
  if (rectOverlapsBoards(design.boards, b, oX, oY, template.width, template.height)) return
  useHistoryStore().record(design)
  b.template = template.id
  b.width = template.width
  b.height = template.height
  // Story 12.8: the breadboard takes the template's size at the origin.
  // Story 12.7: a board stacked above the first one keeps its place — the
  // (0, 0) reset would drop it onto its neighbour (the no-overlap rule
  // arrives with board dragging, Story 12.6).
  if (design.boards[0] === b) {
    b.originX = 0
    b.originY = 0
  }
  if (clearBoard.value) {
    b.components = []
    b.wires = []
  }
  ui.setBoardView('single')
}

// Story 9.6: board trimming lives with the board-size inputs.
const edits = useDesignEdits()

/**
 * Which trims are currently possible for one board — drives the buttons'
 * disabled state, so a side trim is only offered while its edge pad row/
 * column is unused and "Shrink to fit" only while the board is not already
 * tight around the design's bounding box. Story 12.7: per board — each
 * settings block asks about its own board.
 */
function trimStateFor(b: BoardState) {
  const design = workspace.activeDesign
  if (!design) {
    return {
      addLeft: false, addRight: false, addTop: false, addBottom: false,
      left: false, right: false, top: false, bottom: false, fit: false,
    }
  }
  // Story 12.8: a breadboard is fixed — no growing, trimming or shrink-to-fit
  // in any direction, so every resize button is disabled.
  if (isBreadboard(b)) {
    return {
      addLeft: false, addRight: false, addTop: false, addBottom: false,
      left: false, right: false, top: false, bottom: false, fit: false,
    }
  }
  const box = edits.usedBounds(b)
  return {
    // Growing is allowed short of the sanity bound (same cap the size
    // inputs use) and while the extra row/column clears every neighbouring
    // board's pad field (Story 12.6); removing is refused on an edge in use.
    addLeft: b.width < MAX_BOARD && !edits.growBlocked(b, 'left'),
    addRight: b.width < MAX_BOARD && !edits.growBlocked(b, 'right'),
    addTop: b.height < MAX_BOARD && !edits.growBlocked(b, 'top'),
    addBottom: b.height < MAX_BOARD && !edits.growBlocked(b, 'bottom'),
    left: b.width > 1 && (!box || box.minX > b.originX),
    right: b.width > 1 && (!box || box.maxX < b.originX + b.width - 1),
    top: b.height > 1 && (!box || box.minY > b.originY),
    bottom: b.height > 1 && (!box || box.maxY < b.originY + b.height - 1),
    fit:
      !!box &&
      // Story 12.6: a flush frame that would reach a neighbour is refused.
      !edits.fitBlocked(b) &&
      !(
        b.originX === box.minX &&
        b.originY === box.minY &&
        b.width === box.maxX - box.minX + 1 &&
        b.height === box.maxY - box.minY + 1
      ),
  }
}

/** Which state button is lit — exactly one, at all times. */
const litTool = computed<'select' | 'wire' | 'settings'>(() => {
  if (ui.toolbarPanel === 'settings') return 'settings'
  return ui.mode
})

/** Pads to inches at the board's pitch (Story 12.4), for the size read-out. */
function inchesFor(b: BoardState, pads: number): string {
  const pitch = b.pitch ?? 0.1
  return `${+(pads * pitch).toFixed(2)}"`
}

/** Story 9.4: apply a typed board dimension; refuse nonsense by snapping back. */
function onSizeChange(b: BoardState, which: 'width' | 'height', event: Event): void {
  const design = workspace.activeDesign
  if (!design) return
  const input = event.target as HTMLInputElement
  const n = Math.round(Number(input.value))
  if (!Number.isFinite(n) || n < MIN_BOARD) {
    input.value = String(b[which])
    return
  }
  const next = Math.min(MAX_BOARD, n)
  // Story 2.2: a resize that changes nothing records nothing; a real one is
  // a single undo entry.
  if (next !== b[which]) {
    // Story 12.6: a resize that would land on a neighbouring board's pad
    // field is refused — the input snaps back; boards never overlap.
    const rect =
      which === 'width'
        ? { x: b.originX, y: b.originY, w: next, h: b.height }
        : { x: b.originX, y: b.originY, w: b.width, h: next }
    if (rectOverlapsBoards(design.boards, b, rect.x, rect.y, rect.w, rect.h)) {
      input.value = String(b[which])
      return
    }
    useHistoryStore().record(design)
  }
  b[which] = next
  input.value = String(b[which])
}

function onHighlightChange(event: Event): void {
  ui.setShiftToHighlight((event.target as HTMLInputElement).checked)
}

/**
 * Story 12.7: rename a board (the settings block's name field). Like the
 * tab's design rename, this is a label edit — no history entry. An empty
 * name snaps back: every block titles itself with it.
 */
function onNameChange(b: BoardState, event: Event): void {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (!name) {
    input.value = b.name
    return
  }
  b.name = name
}

/** Story 12.1: the size lock is per design — it rides the board into saves. */
function onLockSizeChange(b: BoardState, event: Event): void {
  b.lockSize = (event.target as HTMLInputElement).checked
}

/** Story 12.5: which sides of the board carry pads; per design, saved with it. */
function onPadsChange(b: BoardState, side: 'padsTop' | 'padsBottom', event: Event): void {
  b[side] = (event.target as HTMLInputElement).checked
}

/** Story 12.5 follow-up: master toggle for rendering the pad holes; per design. */
function onShowHolesChange(b: BoardState, event: Event): void {
  b.showHoles = (event.target as HTMLInputElement).checked
}

/**
 * Story 12.4: the board's hole spacing in inches. Geometry stays in pad
 * pitches, so this drives the physical read-outs and records what grid the
 * board really is — no history entry, like the borders. Nonsense snaps back.
 */
const MIN_PITCH = 0.01
const MAX_PITCH = 1

function onPitchChange(b: BoardState, event: Event): void {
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

function onBorderChange(b: BoardState, side: 'top' | 'right' | 'bottom' | 'left', event: Event): void {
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
        <!-- Story 12.7: one settings block per board, in board order — each
             block edits that board only. The first board's name field stays
             hidden (the design name already shows on the tab); the other
             boards' blocks carry it, and only the last board loses the
             delete button. A single-board design looks exactly as before. -->
        <div
          v-for="(b, i) in boards"
          :key="i"
          class="board-block"
          :class="{ separated: boards.length > 1 }"
        >
          <div v-if="i > 0" class="group">
            <span class="group-label">Board name</span>
            <input
              class="size-input"
              type="text"
              :value="b.name"
              title="This board's name — it titles the board's settings, component and net blocks"
              @change="onNameChange(b, $event)"
            />
          </div>

          <div class="group">
            <span class="group-label">Width</span>
            <input
              class="size-input"
              type="number"
              :min="MIN_BOARD"
              :max="MAX_BOARD"
              :value="b.width"
              :disabled="isBreadboard(b)"
              :title="isBreadboard(b) ? 'The breadboard template fixes the board size' : `${b.width} pads = ${inchesFor(b, b.width)}`"
              @change="onSizeChange(b, 'width', $event)"
            />
          </div>
          <div class="group">
            <span class="group-label">Height</span>
            <input
              class="size-input"
              type="number"
              :min="MIN_BOARD"
              :max="MAX_BOARD"
              :value="b.height"
              :disabled="isBreadboard(b)"
              :title="isBreadboard(b) ? 'The breadboard template fixes the board size' : `${b.height} pads = ${inchesFor(b, b.height)}`"
              @change="onSizeChange(b, 'height', $event)"
            />
          </div>
          <p class="hint">{{ inchesFor(b, b.width) }} × {{ inchesFor(b, b.height) }} · {{ b.pitch }}" pitch</p>

          <!-- Story 12.4: the board's hole spacing input is HIDDEN for now
               (user decision) — the plumbing stays: pitch is saved with the
               design, defaults to 0.1", and drives the read-outs above. The
               input returns with the pitch work (Stories 12.10/12.11). -->

          <!-- Story 12.2: real-board presets — pick one, the board resizes.
               Story 12.8: the breadboard templates join the list; picking one
               opens the confirm dialog (the whole pad layout changes). -->
          <div class="group">
            <span class="group-label">Preset</span>
            <select
              class="size-input preset-input"
              title="Start from a real board: a perfboard preset sets the size in pads, a breadboard switches the board to that template"
              @change="onPresetChange(b, $event)"
            >
              <option value="">Choose a board preset…</option>
              <option v-for="p in PRESET_OPTIONS" :key="p.label" :value="p.label">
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
                :value="b.border.top"
                title="Top border, in pad pitches"
                @change="onBorderChange(b, 'top', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="b.border.left"
                title="Left border, in pad pitches"
                @change="onBorderChange(b, 'left', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="b.border.right"
                title="Right border, in pad pitches"
                @change="onBorderChange(b, 'right', $event)"
              />
              <span></span>
              <input
                class="size-input border-input"
                type="number"
                :min="MIN_BORDER"
                :max="MAX_BORDER"
                step="0.5"
                :value="b.border.bottom"
                title="Bottom border, in pad pitches"
                @change="onBorderChange(b, 'bottom', $event)"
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
            <input type="checkbox" :checked="b.showHoles" @change="onShowHolesChange(b, $event)" />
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
                :checked="b.padsTop"
                @change="onPadsChange(b, 'padsTop', $event)"
              />
              Top side
            </label>
            <label class="check">
              <input
                type="checkbox"
                :checked="b.padsBottom"
                @change="onPadsChange(b, 'padsBottom', $event)"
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
            <input type="checkbox" :checked="b.lockSize" @change="onLockSizeChange(b, $event)" />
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
                  :disabled="!trimStateFor(b).addTop"
                  title="Add one pad row to the top"
                  @click="edits.growSide(b, 'top')"
                >
                  ▴
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).top"
                  title="Remove one unused pad row from the top"
                  @click="edits.trimSide(b, 'top')"
                >
                  ▾
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).addLeft"
                  title="Add one pad column to the left"
                  @click="edits.growSide(b, 'left')"
                >
                  ◂
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).left"
                  title="Remove one unused pad column from the left"
                  @click="edits.trimSide(b, 'left')"
                >
                  ▸
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).right"
                  title="Remove one unused pad column from the right"
                  @click="edits.trimSide(b, 'right')"
                >
                  ◂
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).addRight"
                  title="Add one pad column to the right"
                  @click="edits.growSide(b, 'right')"
                >
                  ▸
                </button>
              </div>
              <span></span>
              <div class="resize-pair">
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).addBottom"
                  title="Add one pad row to the bottom"
                  @click="edits.growSide(b, 'bottom')"
                >
                  ▾
                </button>
                <button
                  class="opt resize-btn"
                  :disabled="!trimStateFor(b).bottom"
                  title="Remove one unused pad row from the bottom"
                  @click="edits.trimSide(b, 'bottom')"
                >
                  ▴
                </button>
              </div>
              <span></span>
            </div>
            <button
              class="opt trim-fit"
              :disabled="!trimStateFor(b).fit"
              title="Shrink the board until the design sits flush with all four edges"
              @click="edits.trimToFit(b)"
            >
              Shrink to fit
            </button>
          </div>

          <!-- Story 12.7: delete this board — confirmed, and gone from the
               last board's block (the design must keep one board). -->
          <button
            v-if="boards.length > 1"
            class="opt delete-board"
            title="Delete this board with its components and wires"
            @click="pendingDelete = b"
          >
            Delete board
          </button>
        </div>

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

    <!-- Story 12.8: switching to a breadboard changes the board's whole pad
         layout, so it is confirmed. Teleported to the body so the overlay
         covers the viewport regardless of the toolbar's place in the layout.
         "Clear board" is checked by default: a perfboard layout does not map
         onto a breadboard's strips, so clearing is the safe default; unchecking
         keeps the parts and wires where they are. -->
    <Teleport to="body">
      <div v-if="pendingBreadboard" class="overlay" @click="pendingBreadboard = null">
        <div
          class="confirm-dialog"
          role="dialog"
          aria-label="Switch to breadboard"
          @click.stop
        >
          <div class="confirm-title">Switch to {{ pendingBreadboard.template.label }}?</div>
          <p class="confirm-text">
            The board becomes this breadboard: its tie-point strips, bus rails
            and centre channel replace the pad rectangle.
          </p>
          <label class="confirm-check">
            <input type="checkbox" v-model="clearBoard" />
            Clear board — remove all parts and wires
          </label>
          <!-- Story 12.6: the breadboard would land on a neighbouring
               board's pad field — boards never overlap, so the switch is
               refused until the boards make room. -->
          <p v-if="breadboardBlocked" class="confirm-warn">
            This breadboard would overlap a neighbouring board. Move or
            resize the boards to make room first.
          </p>
          <div class="confirm-buttons">
            <button class="confirm-cancel" @click="pendingBreadboard = null">
              Cancel
            </button>
            <button
              class="confirm-apply"
              :disabled="breadboardBlocked"
              @click="applyBreadboard"
            >
              Switch
            </button>
          </div>
        </div>
      </div>

      <!-- Story 12.7: deleting a board removes it with everything on it, so
           it is confirmed through the same dialog pattern. The counts say
           what the board is taking with it. -->
      <div v-if="pendingDelete" class="overlay" @click="pendingDelete = null">
        <div
          class="confirm-dialog"
          role="dialog"
          :aria-label="`Delete ${pendingDelete.name}`"
          @click.stop
        >
          <div class="confirm-title">
            Delete {{ pendingDelete.name || workspace.activeDesign?.title }}?
          </div>
          <p class="confirm-text">
            The board and everything on it go — {{ pendingDelete.components.length }}
            component{{ pendingDelete.components.length === 1 ? '' : 's' }} and
            {{ pendingDelete.wires.length }} wire{{ pendingDelete.wires.length === 1 ? '' : 's' }},
            plus any wire on another board ending on its pads. This is a single
            undo step.
          </p>
          <div class="confirm-buttons">
            <button class="confirm-cancel" @click="pendingDelete = null">
              Cancel
            </button>
            <button class="confirm-apply" @click="confirmDelete">Delete board</button>
          </div>
        </div>
      </div>
    </Teleport>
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

/* Story 12.7: one settings block per board. With a single board the block
   is invisible chrome — no separator, no name field, no delete button — so
   the settings look exactly as they did before multi-board. With several,
   each block after the first gets a hairline above it. */
.board-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.board-block.separated {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 10px;
}

/* Story 12.7: the destructive action — tinted, but the same button chrome. */
.delete-board {
  width: 100%;
  color: rgba(255, 150, 150, 0.9);
}

.delete-board:hover {
  background: rgba(255, 110, 110, 0.15);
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

/* Story 12.8: the breadboard confirm dialog — the app's overlay/dialog chrome
   (same pattern as the library manager), teleported to the body. */
.overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.confirm-dialog {
  width: 340px;
  max-width: calc(100vw - 32px);
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
  padding: 14px;
}

.confirm-title {
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 6px;
}

.confirm-text {
  margin: 0 0 10px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  line-height: 1.5;
}

.confirm-check {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 11px;
  margin-bottom: 12px;
  cursor: pointer;
}

.confirm-check input {
  accent-color: #7896ff;
}

.confirm-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.confirm-buttons button {
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 5px;
  padding: 5px 14px;
  font-size: 11px;
  cursor: pointer;
  background: #3a3a44;
  color: rgba(255, 255, 255, 0.85);
}

.confirm-apply {
  background: #4a6cf0;
  border-color: #4a6cf0;
  color: #fff;
}

/* Story 12.6: the overlap warning in the breadboard dialog, and the
   refused Switch button. */
.confirm-warn {
  margin: 0 0 10px;
  color: #e5484d;
  font-size: 11px;
  line-height: 1.5;
}

.confirm-apply:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>