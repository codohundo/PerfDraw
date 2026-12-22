<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUiStore } from '../stores/ui'

/**
 * The PerfDraw label doubles as the settings menu (Epic 8): application
 * preferences live here. For now one entry — "Shift to highlight" — which
 * flips what a plain board hover highlights (whole net vs. the single wire
 * segment under the cursor; Shift inverts either way).
 */
const ui = useUiStore()
const open = ref(false)

// A different top-level menu opening closes this one (and vice versa).
watch(
  () => ui.activeMenu,
  (key) => {
    if (key !== null && key !== 'settings') open.value = false
  },
)

function toggle(): void {
  open.value = !open.value
  ui.setActiveMenu(open.value ? 'settings' : null)
}

function close(): void {
  open.value = false
  if (ui.activeMenu === 'settings') ui.setActiveMenu(null)
}

function onToggleChange(event: Event): void {
  ui.setShiftToHighlight((event.target as HTMLInputElement).checked)
  // QOL: a settings change is a one-shot — dismiss the menu so the user is
  // ready to work instead of having to click away first.
  close()
}
</script>

<template>
  <div class="settings-menu">
    <button class="app-name" @click="toggle">PerfDraw</button>

    <template v-if="open">
      <div class="overlay" @click="close"></div>
      <div class="dropdown" role="menu">
        <div class="menu-label">Settings</div>
        <label class="menu-check">
          <input type="checkbox" :checked="ui.shiftToHighlight" @change="onToggleChange" />
          Shift to highlight
        </label>
      </div>
    </template>
  </div>
</template>

<style scoped>
.settings-menu {
  position: relative;
}

.app-name {
  /* Above the click-away overlays so switching from another open menu takes
     a single click. */
  position: relative;
  z-index: 11;
  border: none;
  background: none;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  padding: 4px 10px;
  cursor: pointer;
  border-radius: 4px;
}

.app-name:hover {
  background: rgba(255, 255, 255, 0.12);
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 10;
}

.dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 11;
  display: flex;
  flex-direction: column;
  min-width: 190px;
  padding: 4px;
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}

.menu-label {
  color: rgba(255, 255, 255, 0.45);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 4px 10px 2px;
}

.menu-check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.menu-check:hover {
  background: rgba(255, 255, 255, 0.12);
}

.menu-check input {
  accent-color: #7896ff;
}
</style>