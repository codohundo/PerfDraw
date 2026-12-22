<script setup lang="ts">
import { computed } from 'vue'
import { useDesignNets } from '../composables/useDesignNets'
import { useUiStore } from '../stores/ui'

/**
 * The net list panel (Story 7.3): every net of the active design with its
 * name. Names are user-editable (keyed by the net's soldered pads) and fall
 * back to an automatic name — pin nets default to `<ref>-<pin>`, e.g. U0-1.
 * Hovering a row highlights that net on both board panes, and hovering a
 * net on the board highlights its row here (shared hover key).
 */
const { rows, setName } = useDesignNets()
const ui = useUiStore()

/**
 * Epic 8 (Story 8.3): a pinned wire keeps its net's row highlighted while
 * the selection lasts, alongside the hover highlight.
 */
const pinnedNetKey = computed(() => {
  const p = ui.pinned
  if (!p || p.kind !== 'wire') return null
  const row = rows.value.find((r) => r.net.wireIds.includes(p.id))
  return row ? row.key : null
})
</script>

<template>
  <aside class="net-panel" aria-label="Net list">
    <div class="net-panel-head">
      <span class="net-panel-title">Nets</span>
      <span class="net-count">{{ rows.length }}</span>
    </div>

    <p v-if="rows.length === 0" class="net-empty">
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
  </aside>
</template>

<style scoped>
.net-panel {
  display: flex;
  flex-direction: column;
  width: 240px;
  flex-shrink: 0;
  border-left: 1px solid rgba(0, 0, 0, 0.35);
  background: #232329;
  overflow-y: auto;
}

.net-panel-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.net-panel-title {
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.net-count {
  color: rgba(255, 255, 255, 0.5);
  font-size: 11px;
}

.net-empty {
  margin: 0;
  padding: 10px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 12px;
  line-height: 1.5;
}

.net-list {
  list-style: none;
  margin: 0;
  padding: 6px;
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
  font-size: 12px;
  padding: 4px 6px;
}

.net-name:focus {
  outline: 1px solid rgba(255, 255, 255, 0.4);
}

.net-points {
  color: rgba(255, 255, 255, 0.45);
  font-size: 11px;
  padding: 0 2px;
  word-break: break-all;
}
</style>