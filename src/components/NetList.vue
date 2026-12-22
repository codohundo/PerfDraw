<script setup lang="ts">
import { computed } from 'vue'
import { useDesignNets } from '../composables/useDesignNets'
import { useUiStore } from '../stores/ui'

/**
 * The net list (Story 7.3): always visible at the bottom of the left toolbar,
 * taking about a third of the toolbar's height and scrolling when the list is
 * longer. Every net of the active design with its editable name and its
 * copper as pairs of soldered points — pin labels where pads carry pins, a
 * red X for bare joints; mid-span pins split a wire into two pairs and via
 * corners where the wire keeps going are not shown (electrical junctions
 * only). Hovering a row highlights that net on both board panes, and hovering
 * a net on the board highlights its row here. Clicking a row pins/unpins the
 * net (Story 8.5): the pin highlights it on the board and makes it the Delete
 * key's target — the whole net goes with one press.
 */
const { rows, setName } = useDesignNets()
const ui = useUiStore()

/**
 * Epic 8 (Story 8.3): a pinned wire keeps its net's row highlighted; a net
 * pinned from its own row (Story 8.5) highlights itself.
 */
const pinnedNetKey = computed(() => {
  const p = ui.pinned
  if (!p) return null
  if (p.kind === 'net') return p.id
  if (p.kind !== 'wire') return null
  const row = rows.value.find((r) => r.net.wireIds.includes(p.id))
  return row ? row.key : null
})
</script>

<template>
  <section class="net-list" aria-label="Net list">
    <div class="net-head">
      <span class="net-title">Nets</span>
      <span class="net-count">{{ rows.length }}</span>
    </div>

    <p v-if="rows.length === 0" class="net-empty">
      No nets yet. Draw a wire between two points to create one.
    </p>

    <ul v-else class="net-rows">
      <li
        v-for="row in rows"
        :key="row.key"
        class="net-row"
        :class="{ active: ui.hoverNetKey === row.key || pinnedNetKey === row.key }"
        @mouseenter="ui.setHoverNetKey(row.key)"
        @mouseleave="ui.setHoverNetKey(null)"
        @click="ui.togglePinned({ kind: 'net', id: row.key })"
      >
        <input
          class="net-name"
          :value="row.name"
          spellcheck="false"
          aria-label="Net name"
          @click.stop
          @change="setName(row.key, ($event.target as HTMLInputElement).value.trim())"
        />
        <span class="net-points">
          <template v-if="row.segments.length">
            <span v-for="(seg, i) in row.segments" :key="i">(<span :class="{ bare: seg.a === null }">{{ seg.a ?? 'X' }}</span>,<span :class="{ bare: seg.b === null }">{{ seg.b ?? 'X' }}</span>)</span>
          </template>
          <template v-else>No soldered junctions</template>
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* The bottom third of the toolbar (Story 9.1 tweak); rows scroll when the
   list is longer. */
.net-list {
  flex: 0 0 33%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.net-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 4px;
}

.net-title {
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.net-count {
  color: rgba(255, 255, 255, 0.5);
  font-size: 10px;
}

.net-empty {
  margin: 0;
  padding: 0 2px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  line-height: 1.5;
}

.net-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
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
  cursor: pointer;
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

/* A bare soldered joint: the segment end carries no pin (net list tweak). */
.bare {
  color: #e5484d;
  font-weight: 600;
}
</style>