<script setup lang="ts">
import { provide, ref, watch } from 'vue'
import MenuItem from './MenuItem.vue'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'

/**
 * Top toolbar: one dropdown per top-level component category, generated
 * dynamically from the library (Story 4.2). Picking a component marks it
 * as pending placement (the placement UI lands in the next chunk).
 */
const library = useLibraryStore()
const ui = useUiStore()
const openKey = ref<string | null>(null)

// A different top-level menu opening (including File) closes this one.
watch(
  () => ui.activeMenu,
  (key) => {
    if (key !== null && key !== openKey.value) openKey.value = null
  },
)

function toggle(key: string): void {
  if (openKey.value === key) {
    closeAll()
  } else {
    openKey.value = key
    ui.setActiveMenu(key)
  }
}

function closeAll(): void {
  openKey.value = null
  if (ui.activeMenu !== null && ui.activeMenu !== 'file') ui.setActiveMenu(null)
}

provide('closeMenu', () => {
  openKey.value = null
  if (ui.activeMenu !== null && ui.activeMenu !== 'file') ui.setActiveMenu(null)
})
</script>

<template>
  <nav class="menu-bar" aria-label="Component categories">
    <div v-for="node in library.menuTree" :key="node.key" class="menu-root">
      <button
        class="menu-button"
        :class="{ open: openKey === node.key }"
        @click="toggle(node.key)"
      >
        {{ node.label }}
      </button>

      <template v-if="openKey === node.key">
        <div class="overlay" @click="closeAll"></div>
        <div class="dropdown">
          <MenuItem :node="node" />
        </div>
      </template>
    </div>
  </nav>
</template>

<style scoped>
.menu-bar {
  display: flex;
  align-items: stretch;
  gap: 2px;
}

.menu-root {
  position: relative;
  display: flex;
}

.menu-button {
  /* Above the click-away overlay (z-10) so switching directly from one
     open menu to another takes a single click. */
  position: relative;
  z-index: 11;
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
  padding: 4px 10px;
  cursor: pointer;
  border-radius: 4px;
}

.menu-button:hover,
.menu-button.open {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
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
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}
</style>