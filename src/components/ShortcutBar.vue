<script setup lang="ts">
import { computed } from 'vue'
import { useUiStore } from '../stores/ui'

/**
 * Story 1.4: shortcut hints — a slim bar along the bottom of the screen, to
 * the right of the toolbar, listing every keyboard and wheel shortcut. The
 * configurable keys (Story 1.3) are read from the ui store, so a rebind is
 * reflected here immediately.
 */
const ui = useUiStore()

const items = computed(() => [
  { keys: ui.shortcuts.select.toUpperCase(), label: 'Select' },
  { keys: ui.shortcuts.wire.toUpperCase(), label: 'Wire' },
  { keys: `${ui.shortcuts.delete.toUpperCase()} / Del / ⌫`, label: 'Delete' },
  { keys: ui.shortcuts.rotate.toUpperCase(), label: 'Rotate / flip bend' },
  { keys: '1–4', label: 'Wire size' },
  { keys: 'Ctrl+wheel', label: 'Wire colour' },
  { keys: 'Shift+wheel', label: 'Rotate part / bend order' },
  { keys: 'Wheel', label: 'Zoom' },
  { keys: 'Esc', label: 'Cancel / leave wire mode' },
  { keys: 'Shift+hover', label: 'Highlight scope' },
  { keys: 'Ctrl+Z / Ctrl+Y', label: 'Undo / redo' },
  { keys: 'Ctrl+click', label: 'Add to selection' },
  { keys: 'Ctrl+S / Ctrl+B', label: 'Single / both sides' },
  { keys: 'Ctrl+1 / Ctrl+2', label: 'Top / bottom tab' },
])
</script>

<template>
  <footer class="shortcut-bar" aria-label="Keyboard shortcuts">
    <span v-for="item in items" :key="item.label" class="item">
      <kbd>{{ item.keys }}</kbd>
      {{ item.label }}
    </span>
  </footer>
</template>

<style scoped>
.shortcut-bar {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  padding: 3px 10px;
  background: #26262e;
  border-top: 1px solid rgba(0, 0, 0, 0.3);
  color: rgba(255, 255, 255, 0.55);
  font-size: 10.5px;
  line-height: 1.6;
}

.item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

kbd {
  font-family: inherit;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 4px;
  padding: 0 5px;
}
</style>