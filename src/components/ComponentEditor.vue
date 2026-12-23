<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import EditorCanvas from './EditorCanvas.vue'
import { useEditorStore } from '../stores/editor'
import { useLibraryStore } from '../stores/library'
import {
  pinLabelPlacement,
  DEFAULT_PIN_LABEL_ANCHOR,
  DEFAULT_PIN_LABEL_DIRECTION,
  type PinLabelAnchor,
  type PinLabelDirection,
} from '../model/component'

/**
 * Epic 10 — the component editor window (Story 10.1): a modal window with
 * the 0.1" grid canvas (EditorCanvas), the two drawing tools (pin/outline),
 * and the properties frame (Story 10.4) for name, category path, description
 * and reference prefix. Save (Story 10.5) validates and writes the draft
 * into the in-memory library; Cancel/Escape/close discard it.
 */
const emit = defineEmits<{ (e: 'close'): void }>()
const editor = useEditorStore()
const library = useLibraryStore()

/**
 * Category suggestions for the properties input: every category path already
 * used in the library, expanded to all of its prefixes — a part filed under
 * "ICs / DIP-14" contributes both "ICs" and "ICs / DIP-14" — deduped and
 * sorted. The input stays free-text (datalist): picking a suggestion or
 * typing a brand-new path both work.
 */
const categoryOptions = computed<string[]>(() => {
  const paths = new Set<string>()
  for (const comp of library.components) {
    const path: string[] = []
    for (const segment of comp.category) {
      path.push(segment)
      paths.add(path.join(' / '))
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b))
})

/** Local mirror of the category path input so typing "/" behaves. */
const categoryText = ref(editor.categoryPath())
watch(
  () => editor.draft.category,
  () => {
    categoryText.value = editor.categoryPath()
  },
)

function onCategoryInput(event: Event): void {
  editor.setCategoryPath((event.target as HTMLInputElement).value)
}

function onSave(): void {
  const ok = editor.save()
  if (ok) emit('close')
}

function onCancel(): void {
  emit('close')
}

/**
 * Only a click that STARTS on the backdrop closes the window — a press that
 * begins inside (a tool button, a field) must never dismiss, however the
 * mouse ends up over the overlay. (A button click keeps focus on the button;
 * the browser then dispatches the click on the common ancestor — the overlay
 * — but the press started inside, so the guard holds.)
 */
let backdropPress = false

function onOverlayDown(event: MouseEvent): void {
  backdropPress = event.target === event.currentTarget
}

function onOverlayClick(): void {
  if (backdropPress) onCancel()
  backdropPress = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.stopPropagation()
    onCancel()
  }
}

const title = computed(() =>
  editor.isExisting ? `Edit component — ${editor.draft.name || '(unnamed)'}` : 'New component',
)

const selectedPin = computed(() =>
  editor.selectedPin === -1 ? null : editor.draft.pins[editor.selectedPin],
)
const selectedPoint = computed(() =>
  editor.selectedPoint === -1 ? null : editor.draft.outline[editor.selectedPoint],
)

/**
 * Story 10.7: the pin-label anchor control — a 3×3 grid of radio buttons on
 * a pin. The centre cell is the pin itself (not selectable); the other
 * eight sit half a pitch away in the eight surrounding directions. Row-major
 * order so CSS grid lays it out as drawn.
 */
interface AnchorCell {
  value: PinLabelAnchor | null
  title: string
}
const anchorCells: AnchorCell[] = [
  { value: 'tl', title: 'Top left' },
  { value: 'tm', title: 'Top' },
  { value: 'tr', title: 'Top right' },
  { value: 'ml', title: 'Left' },
  { value: null, title: 'The pin' },
  { value: 'mr', title: 'Right' },
  { value: 'bl', title: 'Bottom left' },
  { value: 'bm', title: 'Bottom' },
  { value: 'br', title: 'Bottom right' },
]

/**
 * Story 10.7: the text-direction control — four radio buttons in a diamond
 * (up/left/right/down) around the anchor point, choosing which way the
 * label text runs from it. The centre marks the anchor point itself.
 */
interface DirCell {
  value: PinLabelDirection | null
  title: string
}
const dirCells: DirCell[] = [
  { value: null, title: '' },
  { value: 'up', title: 'Text runs up' },
  { value: null, title: '' },
  { value: 'left', title: 'Text runs left' },
  { value: null, title: 'Anchor point' },
  { value: 'right', title: 'Text runs right' },
  { value: null, title: '' },
  { value: 'down', title: 'Text runs down' },
  { value: null, title: '' },
]

/** Live preview of the current anchor + direction on one sample pin. */
const labelPreview = computed(() =>
  pinLabelPlacement(editor.draft.pinLabelAnchor, editor.draft.pinLabelDirection),
)

/**
 * The factory settings, ringed on their buttons so the default is visible
 * next to the current pick: a ring means "default", the fill means "selected
 * now" — a ringed-and-filled button is the default in use.
 */
const defaultAnchor = DEFAULT_PIN_LABEL_ANCHOR
const defaultDirection = DEFAULT_PIN_LABEL_DIRECTION

function cellTitle(title: string, isDefault: boolean): string {
  return isDefault ? `${title} — default` : title
}
</script>

<template>
  <div class="overlay" @mousedown="onOverlayDown" @click="onOverlayClick">
    <div
      class="window"
      role="dialog"
      aria-label="Component editor"
      @click.stop
      @keydown="onKeydown"
      tabindex="-1"
    >
      <div class="head">
        <span class="title">{{ title }}</span>
        <div class="tools">
          <button
            class="tool"
            :class="{ active: editor.tool === 'pin' }"
            title="Pin tool (place and name pins)"
            @click="editor.setTool('pin')"
          >
            Pin
          </button>
          <button
            class="tool"
            :class="{ active: editor.tool === 'outline' }"
            title="Outline tool (draw the body outline)"
            @click="editor.setTool('outline')"
          >
            Outline
          </button>
        </div>
        <button class="close" aria-label="Close editor" @click="onCancel">✕</button>
      </div>

      <div class="body">
        <EditorCanvas />

        <div class="side">
          <!-- Properties frame (Story 10.4) -->
          <section class="props">
            <h3>Properties</h3>
            <label class="field">
              <span>Part Name <span class="req" title="Required">*</span></span>
              <input v-model="editor.draft.name" type="text" placeholder="e.g. 74HC00" />
            </label>
            <label class="field">
              <span>Part Number</span>
              <input v-model="editor.draft.partNumber" type="text" placeholder="e.g. SN74HC00N" />
            </label>
            <label class="field">
              <span>Part Source</span>
              <input v-model="editor.draft.partSource" type="text" placeholder="e.g. Digi-Key" />
            </label>
            <label class="field">
              <span>Category</span>
              <input
                :value="categoryText"
                type="text"
                placeholder="e.g. ICs / DIP-14"
                list="category-options"
                @input="onCategoryInput"
              />
              <datalist id="category-options">
                <option v-for="opt in categoryOptions" :key="opt" :value="opt" />
              </datalist>
            </label>
            <label class="field">
              <span>Ref prefix</span>
              <input
                v-model="editor.draft.refPrefix"
                type="text"
                maxlength="3"
                placeholder="(inferred)"
              />
            </label>

            <!-- Story 10.7: pin label anchor + text direction. The anchor
                 grid sits on a pin (centre cell); the diamond picks which
                 way the text runs from the anchor point; the preview shows
                 the result on a sample pin. -->
            <div class="field">
              <span>Pin labels — anchor &amp; text direction</span>
              <div class="label-ctrls">
                <div class="anchor-grid" role="radiogroup" aria-label="Pin label anchor">
                  <template v-for="(cell, i) in anchorCells" :key="i">
                    <span v-if="cell.value === null" class="anchor-pin" :title="cell.title"></span>
                    <label
                      v-else
                      class="anchor-cell"
                      :title="cellTitle(cell.title, cell.value === defaultAnchor)"
                    >
                      <input
                        type="radio"
                        name="pin-label-anchor"
                        :value="cell.value!"
                        v-model="editor.draft.pinLabelAnchor"
                        :class="{ 'is-default': cell.value === defaultAnchor }"
                      />
                    </label>
                  </template>
                </div>
                <div class="dir-diamond" role="radiogroup" aria-label="Pin label text direction">
                  <template v-for="(cell, i) in dirCells" :key="i">
                    <span
                      v-if="cell.value === null"
                      :class="i === 4 ? 'dir-center' : 'dir-empty'"
                      :title="cell.title"
                    ></span>
                    <label
                      v-else
                      class="dir-cell"
                      :title="cellTitle(cell.title, cell.value === defaultDirection)"
                    >
                      <input
                        type="radio"
                        name="pin-label-direction"
                        :value="cell.value!"
                        v-model="editor.draft.pinLabelDirection"
                        :class="{ 'is-default': cell.value === defaultDirection }"
                      />
                    </label>
                  </template>
                </div>
                <svg class="label-preview" viewBox="-2.4 -2.4 4.8 4.8" aria-hidden="true">
                  <circle cx="0" cy="0" r="0.3" class="pv-pin" />
                  <text
                    :x="labelPreview.dx"
                    :y="labelPreview.dy"
                    :transform="
                      labelPreview.rotation
                        ? `rotate(${labelPreview.rotation} ${labelPreview.dx} ${labelPreview.dy})`
                        : undefined
                    "
                    :text-anchor="labelPreview.textAnchor"
                    class="pv-text"
                  >
                    1 A
                  </text>
                </svg>
              </div>
            </div>
            <label class="field">
              <span>Description</span>
              <textarea v-model="editor.draft.description" rows="3" />
            </label>
          </section>

          <!-- Selection details -->
          <section v-if="selectedPin" class="props">
            <h3>Pin {{ selectedPin.number }}</h3>
            <label class="field">
              <span>Name</span>
              <input
                :value="selectedPin.name"
                type="text"
                placeholder="(number only)"
                @input="editor.setPinName(editor.selectedPin, ($event.target as HTMLInputElement).value)"
              />
            </label>
            <p class="coords">at ({{ selectedPin.x }}, {{ selectedPin.y }})</p>
          </section>
          <section v-else-if="selectedPoint" class="props">
            <h3>Outline point {{ editor.selectedPoint + 1 }}</h3>
            <p class="coords">
              at ({{ selectedPoint.x }}, {{ selectedPoint.y }}) — drag on the canvas to move
            </p>
          </section>

          <!-- Save (Story 10.5) -->
          <div class="foot">
            <ul v-if="editor.errors.length > 0" class="errors">
              <li v-for="(err, i) in editor.errors" :key="i">{{ err }}</li>
            </ul>
            <div class="buttons">
              <button class="cancel" @click="onCancel">Cancel</button>
              <button class="save" @click="onSave">Save to library</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}

.window {
  width: min(1060px, calc(100vw - 48px));
  height: min(680px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.55);
  padding: 10px;
  outline: none;
}

.head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 2px 4px 10px;
}

.title {
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tools {
  display: flex;
  gap: 4px;
  margin-left: auto;
}

.tool {
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: none;
  color: rgba(255, 255, 255, 0.75);
  font-size: 12px;
  padding: 4px 12px;
  border-radius: 5px;
  cursor: pointer;
}

.tool:hover {
  background: rgba(255, 255, 255, 0.08);
}

.tool.active {
  background: rgba(120, 160, 255, 0.25);
  border-color: rgba(120, 160, 255, 0.6);
  color: #fff;
}

.close {
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 13px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.close:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

.body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 10px;
}

.side {
  width: 240px;
  flex: 0 0 240px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
}

.props {
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.props h3 {
  margin: 0;
  color: rgba(255, 255, 255, 0.8);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.field span {
  color: rgba(255, 255, 255, 0.5);
  font-size: 10px;
}

/* The mandatory marker beside the part name label. */
.field .req {
  color: #e5484d;
  font-size: 11px;
}

/* --- Story 10.7: pin-label anchor grid + direction diamond + preview --- */
.label-ctrls {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
}

/* The 3×3 anchor grid: eight small radios around a pin dot in the centre. */
.anchor-grid {
  display: grid;
  grid-template-columns: repeat(3, 14px);
  grid-template-rows: repeat(3, 14px);
  gap: 2px;
}

.anchor-pin {
  /* The pin itself: gold, like the board's pads. */
  width: 10px;
  height: 10px;
  margin: 2px;
  border-radius: 50%;
  background: #d9a441;
}

.anchor-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.anchor-cell input {
  appearance: none;
  /* Fill the whole cell: the selected button is a solid disc, obvious at a
     glance next to the fainter unselected ones. */
  width: 14px;
  height: 14px;
  margin: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
}

.anchor-cell input:checked {
  background: #7896ff;
  border-color: #7896ff;
}

/* The factory-default cell: a faint ring around the button, visible whether
   or not it is the current pick (filled = selected, ringed = default). */
.anchor-cell input.is-default {
  box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.4);
}

/* The diamond: up/left/right/down radios around the anchor point. */
.dir-diamond {
  display: grid;
  grid-template-columns: repeat(3, 14px);
  grid-template-rows: repeat(3, 14px);
  gap: 1px;
}

.dir-empty {
  width: 100%;
  height: 100%;
}

.dir-center {
  /* The anchor point the text runs from. */
  width: 6px;
  height: 6px;
  margin: 4px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.45);
}

.dir-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.dir-cell input {
  appearance: none;
  /* Whole-cell disc, same treatment as the anchor grid. */
  width: 14px;
  height: 14px;
  margin: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
}

.dir-cell input:checked {
  background: #7896ff;
  border-color: #7896ff;
}

/* The factory-default direction: same ring treatment as the anchor grid. */
.dir-cell input.is-default {
  box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.4);
}

/* Sample-pin preview of the chosen anchor + direction. */
.label-preview {
  width: 52px;
  height: 52px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 5px;
  background: #232329;
}

.label-preview .pv-pin {
  fill: #d9a441;
}

.label-preview .pv-text {
  fill: rgba(255, 255, 255, 0.85);
  font-size: 0.8px;
  user-select: none;
}

.field input,
.field textarea {
  background: #1e1e24;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 4px;
  color: #fff;
  font-size: 12px;
  font-family: inherit;
  padding: 4px 6px;
  resize: vertical;
}

.field input:focus,
.field textarea:focus {
  outline: none;
  border-color: rgba(120, 160, 255, 0.6);
}

.coords {
  margin: 0;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
}

.foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.errors {
  margin: 0;
  padding: 6px 8px 6px 22px;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.4);
  border-radius: 5px;
  color: #f2aeb2;
  font-size: 10px;
}

.buttons {
  display: flex;
  gap: 6px;
}

.buttons button {
  flex: 1;
  border-radius: 5px;
  font-size: 12px;
  padding: 6px 0;
  cursor: pointer;
}

.cancel {
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: none;
  color: rgba(255, 255, 255, 0.75);
}

.cancel:hover {
  background: rgba(255, 255, 255, 0.08);
}

.save {
  border: 1px solid rgba(120, 200, 120, 0.5);
  background: rgba(120, 200, 120, 0.18);
  color: #cfeccf;
  font-weight: 600;
}

.save:hover {
  background: rgba(120, 200, 120, 0.3);
}
</style>