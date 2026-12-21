<script setup lang="ts">
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()
</script>

<template>
  <div class="tab-bar" role="tablist" aria-label="Open designs">
    <div
      v-for="design in workspace.designs"
      :key="design.id"
      class="tab"
      :class="{ active: design.id === workspace.activeId }"
      role="tab"
      :aria-selected="design.id === workspace.activeId"
      :title="design.title"
      @click="workspace.setActive(design.id)"
    >
      <span class="tab-title">{{ design.title }}</span>
      <button
        class="tab-close"
        aria-label="Close design"
        @click.stop="workspace.closeDesign(design.id)"
      >
        ×
      </button>
    </div>

    <button class="tab-new" title="New design" aria-label="New design" @click="workspace.addDesign()">
      +
    </button>
  </div>
</template>

<style scoped>
.tab-bar {
  display: flex;
  align-items: stretch;
  gap: 2px;
  padding: 6px 8px 0;
  background: var(--tab-bar-bg, #2b2b33);
  border-bottom: 1px solid rgba(0, 0, 0, 0.25);
  user-select: none;
  overflow-x: auto;
}

.tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px 6px 0 0;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.65);
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
}

.tab:hover {
  background: rgba(255, 255, 255, 0.12);
}

.tab.active {
  background: var(--workspace-bg, #1e1e24);
  color: #fff;
}

.tab-title {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-close {
  border: none;
  background: none;
  color: inherit;
  font-size: 15px;
  line-height: 1;
  padding: 3px 6px;
  border-radius: 4px;
  cursor: pointer;
}

.tab-close:hover {
  background: rgba(255, 255, 255, 0.2);
}

.tab-new {
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.65);
  font-size: 16px;
  padding: 0 10px;
  cursor: pointer;
  border-radius: 6px 6px 0 0;
}

.tab-new:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
</style>