<script setup lang="ts">
import { inject, shallowRef } from 'vue'
import type { MenuNode } from '../stores/library'
import { useLibraryStore } from '../stores/library'

defineProps<{ node: MenuNode }>()

const library = useLibraryStore()
const closeMenu = inject<() => void>('closeMenu', () => {})

// The single submenu flyout open at this level. Hovering or clicking a
// different category swaps it (so opening one closes the others); the
// actions only ever OPEN — never toggle — otherwise a plain click
// (hover-then-press) would close what the hover just opened.
// shallowRef on purpose: a deep ref would wrap the node in a reactive
// proxy and `opened === child` (identity compare) would never match.
const opened = shallowRef<MenuNode | null>(null)

function open(node: MenuNode): void {
  opened.value = node
}

function tooltipFor(comp: MenuNode['components'][number]): string {
  const where = comp.category.join(' / ')
  return comp.description ? `${comp.name} — ${comp.description} (${where})` : `${comp.name} (${where})`
}

function pick(guid: string): void {
  library.setPending(guid)
  closeMenu()
}
</script>

<template>
  <div class="menu-col">
    <button
      v-for="comp in node.components"
      :key="comp.guid"
      class="row"
      :title="tooltipFor(comp)"
      @click="pick(comp.guid)"
    >
      {{ comp.name }}
    </button>

    <div
      v-for="child in node.children"
      :key="child.key"
      class="row sub"
      @mouseenter="open(child)"
      @click="open(child)"
    >
      <span>{{ child.label }}</span>
      <span class="arrow">▸</span>

      <div v-if="opened === child" class="flyout">
        <MenuItem :node="child" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.menu-col {
  display: flex;
  flex-direction: column;
  min-width: 170px;
  padding: 4px;
}

.row {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  text-align: left;
  padding: 6px 10px;
  cursor: pointer;
  border-radius: 4px;
  white-space: nowrap;
}

.row:hover {
  background: rgba(255, 255, 255, 0.12);
}

.arrow {
  color: rgba(255, 255, 255, 0.75);
}

.flyout {
  position: absolute;
  left: 100%;
  top: -4px;
  z-index: 12;
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}
</style>