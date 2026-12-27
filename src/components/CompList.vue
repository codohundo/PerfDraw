<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The component list (Story 9.5): the bottom strip's other half — one row per
 * component placed on the active design, showing its reference designator,
 * instance name (Story 5.5 — defaults to the part's name, editable per
 * placement) and pin count, sorted by reference (naturally, so U2 precedes
 * U10). Wiring-tool pins (the library's "Pin" part, TPs) are left out: they
 * are solder joints the net list already shows, not parts to find. Hovering a
 * row rings that component's pins on both board panes — the same see-what-this-
 * is pattern as the net list — and clicking a row pins/unpins it (with Ctrl/
 * Cmd adding, Story 8.4), making it the Delete key's target. Clicking the
 * name turns the row into an inline editor: every keystroke is saved straight
 * onto the placed instance (no Save button); Enter or a click away finishes,
 * Escape puts the old name back.
 */
const ui = useUiStore()
const workspace = useWorkspaceStore()
const library = useLibraryStore()

interface CompRow {
  id: string
  ref: string
  name: string
  pinCount: number | null
  /** Story 4.6: the part was deleted from the library (tombstone). */
  deleted: boolean
}

interface CompBlock {
  /**
   * The board's name titles the block. A single-board design keeps the
   * plain "Components" title, so the list reads exactly as it did before.
   */
  title: string
  empty: string
  rows: CompRow[]
}

/** One board's components as list rows: wiring pins out, sorted by ref. */
function rowsOf(
  placed: { id: string; guid: string; ref: string; name: string }[],
): CompRow[] {
  return placed
    .map((c): CompRow | null => {
      const lib = library.components.find((l) => l.guid === c.guid)
      // Wiring-tool pins are joints, not parts — the net list covers them.
      // Checked by name so a tombstoned "Pin" part still hides its TPs.
      if (lib && lib.name === 'Pin') return null
      return {
        id: c.id,
        ref: c.ref,
        // Story 5.5: the instance's own name; instances saved before names
        // existed fall back to the library part name.
        name: c.name || lib?.name || '(missing part)',
        pinCount: lib?.pins.length ?? null,
        deleted: lib?.deleted === true,
      }
    })
    .filter((r): r is CompRow => r !== null)
    .sort((a, b) =>
      a.ref.localeCompare(b.ref, undefined, { numeric: true }) || a.name.localeCompare(b.name),
    )
}

/**
 * Story 12.7: one block per board, in board order, each titled with the
 * board's name — the component list tells the boards apart. A single-board
 * design keeps its one "Components" block, unchanged.
 */
const blocks = computed<CompBlock[]>(() => {
  const design = workspace.activeDesign
  if (!design) return []
  const multi = design.boards.length > 1
  return design.boards.map((b) => ({
    title: multi ? b.name || design.title : 'Components',
    empty: multi
      ? 'No components on this board yet.'
      : 'No components yet. Pick one from the Part menu to place it.',
    rows: rowsOf(b.components),
  }))
})

/** True when a row's component is in the pinned selection (Story 8.3/8.4). */
function isPinned(id: string): boolean {
  return ui.pinned.some((p) => p.kind === 'component' && p.id === id)
}

// --- Inline rename (Story 5.5) ---

/** The row whose name is being edited, or null when no row is. */
const editingId = ref<string | null>(null)
const editValue = ref('')
/** The instance's saved name when editing started, for Escape to restore. */
let editOriginal = ''
/** The open editor's input, focused once when it swaps in. */
const editInput = ref<HTMLInputElement | null>(null)

function placedOf(id: string) {
  return workspace.activeDesign?.boards.flatMap((b) => b.components).find((c) => c.id === id) ?? null
}

function startEdit(row: CompRow, event: Event): void {
  // The press must not reach the row (that would pin the component).
  event.stopPropagation()
  const placed = placedOf(row.id)
  if (!placed) return
  editOriginal = placed.name
  editValue.value = placed.name || row.name
  editingId.value = row.id
  // Focus and select-all once the editor has swapped in — a rename usually
  // replaces. This must NOT run on every re-render (which each keystroke
  // causes, since the save feeds the rows computed): a ref FUNCTION gets
  // re-invoked on re-patch and would re-select the text under the user's
  // fingers. A plain template ref + nextTick fires exactly once. The ref
  // lives inside the v-for, though, so Vue hands over an array — even
  // though only one row edits at a time (index [0] is the open editor).
  void nextTick(() => {
    const el = editInput.value as HTMLInputElement[] | HTMLInputElement | null
    const input = Array.isArray(el) ? el[0] : el
    input?.focus()
    input?.select()
  })
}

/** Every keystroke is the save — the design auto-persists on its own. The
 *  local binding updates in lockstep so the input stays controlled and the
 *  re-render each save triggers never fights what was just typed. */
function onEditInput(event: Event): void {
  const id = editingId.value
  if (!id) return
  const value = (event.target as HTMLInputElement).value
  editValue.value = value
  const placed = placedOf(id)
  if (placed) placed.name = value
}

function endEdit(): void {
  editingId.value = null
}

function onEditKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    ;(event.target as HTMLInputElement).blur()
    endEdit()
  } else if (event.key === 'Escape') {
    const id = editingId.value
    if (id) {
      const placed = placedOf(id)
      if (placed) placed.name = editOriginal
    }
    endEdit()
  }
}

</script>

<template>
  <section class="comp-list" aria-label="Component list">
    <!-- Story 12.7: one scrollable area holding a block per board (a
         single-board design gets one "Components" block — the list reads as
         it always did). Each block: the board's name, its count, its rows. -->
    <div class="comp-scroll">
      <template v-for="(block, bi) in blocks" :key="bi">
        <div class="comp-head" :class="{ stacked: blocks.length > 1 && bi > 0 }">
          <span class="comp-title">{{ block.title }}</span>
          <span class="comp-count">{{ block.rows.length }}</span>
        </div>

        <p v-if="block.rows.length === 0" class="comp-empty">{{ block.empty }}</p>

        <ul v-else class="comp-rows">
      <li
        v-for="row in block.rows"
        :key="row.id"
        class="comp-row"
        :class="{
          active: ui.hoverComponentId === row.id || isPinned(row.id),
          gone: row.deleted,
        }"
        @mouseenter="ui.setHoverComponentId(row.id)"
        @mouseleave="ui.setHoverComponentId(null)"
        @click="
          ui.togglePinned({ kind: 'component', id: row.id }, $event.ctrlKey || $event.metaKey)
        "
      >
        <span class="comp-ref">{{ row.ref || row.name }}</span>
        <span
          v-if="editingId !== row.id"
          class="comp-name"
          title="Click to rename this instance"
          @click="startEdit(row, $event)"
        >
          {{ row.ref ? row.name : '' }}
        </span>
        <input
          v-else
          ref="editInput"
          class="comp-name comp-edit"
          :value="editValue"
          aria-label="Instance name"
          @input="onEditInput"
          @keydown="onEditKeydown"
          @blur="endEdit"
          @click.stop
        />
        <!-- Story 4.6: a part deleted from the library keeps working on the
             board; the row says so. -->
        <span v-if="row.deleted" class="comp-deleted" title="This part was deleted from the library">
          deleted
        </span>
        <span class="comp-pins">
          {{ row.pinCount === null ? '—' : `${row.pinCount} ${row.pinCount === 1 ? 'pin' : 'pins'}` }}
        </span>
      </li>
        </ul>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* The bottom strip's component half (Story 9.5), stacked above the net list
   in the toolbar; rows scroll when the list is longer. */
.comp-list {
  flex: 0 0 30%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 6px;
}

.comp-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 4px;
}

.comp-title {
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.comp-count {
  color: rgba(255, 255, 255, 0.5);
  font-size: 10px;
}

.comp-empty {
  margin: 0;
  padding: 0 2px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  line-height: 1.5;
}

/* Story 12.7: the scrollable area holding every board's block — one
   scrollbar serves the whole list. */
.comp-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

/* Story 12.7: blocks after the first get a hairline above. */
.comp-head.stacked {
  margin-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 6px;
}

.comp-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.comp-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 3px 4px;
  border-radius: 5px;
  border: 1px solid transparent;
  cursor: pointer;
  font-size: 11px;
}

.comp-row.active {
  background: rgba(120, 150, 255, 0.18);
  border-color: rgba(120, 150, 255, 0.5);
}

.comp-ref {
  color: #fff;
  font-weight: 600;
}

.comp-name {
  flex: 1;
  color: rgba(255, 255, 255, 0.7);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Clicking the name swaps it for this inline editor; typing saves live. */
.comp-edit {
  flex: 1;
  min-width: 0;
  background: #1e1e24;
  border: 1px solid rgba(120, 160, 255, 0.6);
  border-radius: 4px;
  color: #fff;
  font-size: 11px;
  font-family: inherit;
  padding: 1px 4px;
}

.comp-edit:focus {
  outline: none;
}

.comp-pins {
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  margin-left: auto;
}

/* Story 4.6: instances of a deleted part stay fully usable — the row just
   dims and carries the marker. */
.comp-row.gone .comp-ref,
.comp-row.gone .comp-name {
  color: rgba(255, 255, 255, 0.4);
}

.comp-deleted {
  color: #e5484d;
  font-size: 9px;
  border: 1px solid rgba(229, 72, 77, 0.5);
  border-radius: 4px;
  padding: 0 4px;
  white-space: nowrap;
}
</style>