<script setup lang="ts">
import { computed } from 'vue'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The component list (Story 9.5): the bottom strip's other half — one row per
 * component placed on the active design, showing its reference designator,
 * part name and pin count, sorted by reference (naturally, so U2 precedes
 * U10). Wiring-tool pins (the library's "Pin" part, TPs) are left out: they
 * are solder joints the net list already shows, not parts to find. Hovering a
 * row rings that component's pins on both board panes — the same see-what-this-
 * is pattern as the net list — and clicking a row pins/unpins it (with Ctrl/
 * Cmd adding, Story 8.4), making it the Delete key's target.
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

const rows = computed<CompRow[]>(() => {
  const design = workspace.activeDesign
  if (!design) return []
  return design.board.components
    .map((c): CompRow | null => {
      const lib = library.components.find((l) => l.guid === c.guid)
      // Wiring-tool pins are joints, not parts — the net list covers them.
      // Checked by name so a tombstoned "Pin" part still hides its TPs.
      if (lib && lib.name === 'Pin') return null
      return {
        id: c.id,
        ref: c.ref,
        name: lib?.name ?? '(missing part)',
        pinCount: lib?.pins.length ?? null,
        deleted: lib?.deleted === true,
      }
    })
    .filter((r): r is CompRow => r !== null)
    .sort((a, b) =>
      a.ref.localeCompare(b.ref, undefined, { numeric: true }) || a.name.localeCompare(b.name),
    )
})

/** True when a row's component is in the pinned selection (Story 8.3/8.4). */
function isPinned(id: string): boolean {
  return ui.pinned.some((p) => p.kind === 'component' && p.id === id)
}
</script>

<template>
  <section class="comp-list" aria-label="Component list">
    <div class="comp-head">
      <span class="comp-title">Components</span>
      <span class="comp-count">{{ rows.length }}</span>
    </div>

    <p v-if="rows.length === 0" class="comp-empty">
      No components yet. Pick one from the Part menu to place it.
    </p>

    <ul v-else class="comp-rows">
      <li
        v-for="row in rows"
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
        <span class="comp-name">{{ row.ref ? row.name : '' }}</span>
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

.comp-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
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