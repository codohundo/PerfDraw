<script setup lang="ts">
import { useUiStore } from '../stores/ui'
import { WIRE_PALETTE, type WireRouting, type WireSize } from '../model/wire'

/**
 * Wire tool defaults (Stories 6.2/6.3): routing style, size, and colour for
 * newly drawn wires. A tool preference rather than design content — the
 * picks persist across sessions and designs (ui store). Per-wire overrides
 * arrive with selection in Epic 8.
 */
const ui = useUiStore()

const colors = Object.keys(WIRE_PALETTE)
const sizes: WireSize[] = ['tiny', 'small', 'medium', 'large']
const routings: Array<{ key: WireRouting; label: string }> = [
  { key: 'straight', label: 'Straight' },
  { key: 'manhattan', label: 'Manhattan' },
]
</script>

<template>
  <div class="wire-bar">
    <div class="group">
      <!-- Epic 8: the mode toggle. Click to switch between wire mode (clicks
           draw wires) and select mode (clicks pin the highlight); Escape also
           returns to select mode. -->
      <button
        class="mode-btn"
        :class="{ on: ui.mode === 'wire' }"
        :aria-pressed="ui.mode === 'wire'"
        :title="ui.mode === 'wire' ? 'Wire mode — click to switch to select mode' : 'Select mode — click to switch to wire mode'"
        @click="ui.toggleMode()"
      >
        {{ ui.mode === 'wire' ? 'Wire' : 'Select' }}
      </button>
      <div class="seg">
        <button
          v-for="r in routings"
          :key="r.key"
          class="seg-btn"
          :class="{ on: ui.wireRouting === r.key }"
          :aria-pressed="ui.wireRouting === r.key"
          @click="ui.setWireRouting(r.key)"
        >
          {{ r.label }}
        </button>
      </div>
    </div>

    <div class="group">
      <span class="group-label">Size</span>
      <div class="seg">
        <button
          v-for="s in sizes"
          :key="s"
          class="seg-btn"
          :class="{ on: ui.wireSize === s }"
          :aria-pressed="ui.wireSize === s"
          @click="ui.setWireSize(s)"
        >
          {{ s }}
        </button>
      </div>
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

    <button
      class="nets-toggle"
      :class="{ on: ui.netPanelOpen }"
      :aria-pressed="ui.netPanelOpen"
      @click="ui.toggleNetPanel()"
    >
      Nets
    </button>
  </div>
</template>

<style scoped>
.wire-bar {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 3px 10px;
  background: #26262e;
  border-bottom: 1px solid rgba(0, 0, 0, 0.25);
  font-size: 12px;
  user-select: none;
}

.group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.group-label {
  color: rgba(255, 255, 255, 0.5);
}

.mode-btn {
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  padding: 3px 9px;
  cursor: pointer;
  min-width: 48px;
}

.mode-btn:hover {
  background: rgba(255, 255, 255, 0.1);
}

.mode-btn.on {
  background: rgba(120, 150, 255, 0.35);
  color: #fff;
}

.seg {
  display: flex;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  overflow: hidden;
}

.seg-btn {
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  padding: 3px 9px;
  cursor: pointer;
}

.seg-btn + .seg-btn {
  border-left: 1px solid rgba(255, 255, 255, 0.18);
}

.seg-btn:hover {
  background: rgba(255, 255, 255, 0.1);
}

.seg-btn.on {
  background: rgba(120, 150, 255, 0.35);
  color: #fff;
}

.swatches {
  display: flex;
  gap: 4px;
}

.swatch {
  width: 14px;
  height: 14px;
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

.nets-toggle {
  margin-left: auto;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  padding: 3px 12px;
  cursor: pointer;
}

.nets-toggle:hover {
  background: rgba(255, 255, 255, 0.1);
}

.nets-toggle.on {
  background: rgba(120, 150, 255, 0.35);
  color: #fff;
}
</style>