<script setup lang="ts">
import BoardWorkspace from './BoardWorkspace.vue'
import WireSettingsBar from './WireSettingsBar.vue'
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()
</script>

<template>
  <template v-if="workspace.activeDesign">
    <WireSettingsBar />
    <BoardWorkspace />
  </template>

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