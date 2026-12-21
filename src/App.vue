<script setup lang="ts">
import { onMounted } from 'vue'
import TabBar from './components/TabBar.vue'
import DesignView from './components/DesignView.vue'
import { useWorkspaceStore } from './stores/workspace'

const workspace = useWorkspaceStore()

// Open with one design ready to go (Story 1.1).
onMounted(() => {
  if (workspace.designs.length === 0) {
    workspace.addDesign()
  }
})
</script>

<template>
  <div class="app">
    <TabBar />
    <DesignView />
  </div>
</template>

<style>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--workspace-bg, #1e1e24);
}
</style>