<script setup lang="ts">
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()
</script>

<template>
  <div v-if="workspace.activeDesign" class="design-view">
    <p class="placeholder">
      {{ workspace.activeDesign.title }} — board view arrives with Epic 3.
    </p>
    <p class="placeholder">
      Default board: {{ workspace.activeDesign.board.height }} pads tall &times;
      {{ workspace.activeDesign.board.width }} pads wide.
    </p>
  </div>

  <div v-else class="design-view empty">
    <p>No designs open.</p>
    <button @click="workspace.addDesign()">New design</button>
  </div>
</template>

<style scoped>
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