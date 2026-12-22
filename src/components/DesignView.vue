<script setup lang="ts">
import BoardWorkspace from './BoardWorkspace.vue'
import Toolbar from './Toolbar.vue'
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()
</script>

<template>
  <template v-if="workspace.activeDesign">
    <!-- Story 9.1: the toolbar owns the left edge of the working area, with
         the board panes to its right; the net list (Story 7.3) lives at the
         bottom of the toolbar. -->
    <div class="design-body">
      <Toolbar />
      <BoardWorkspace />
    </div>
  </template>

  <div v-else class="design-view empty">
    <p>No designs open.</p>
    <button @click="workspace.addDesign()">New design</button>
  </div>
</template>

<style scoped>
.design-body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.design-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: rgba(255, 255, 255, 0.7);
}

.placeholder {
  margin: 0;
  font-size: 14px;
}

.empty button {
  margin-top: 8px;
  padding: 6px 14px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  cursor: pointer;
}

.empty button:hover {
  background: rgba(255, 255, 255, 0.16);
}
</style>