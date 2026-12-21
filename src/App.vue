<script setup lang="ts">
import { onMounted } from 'vue'
import FileMenu from './components/FileMenu.vue'
import TabBar from './components/TabBar.vue'
import DesignView from './components/DesignView.vue'
import { useWorkspaceStore } from './stores/workspace'

const workspace = useWorkspaceStore()

onMounted(() => {
  // Story 2.3: come back to what was open last time.
  if (!workspace.restoreFromLocalStorage()) {
    workspace.addDesign()
  }

  // Story 2.3: auto-persist on every change (debounced so rapid edits
  // don't hammer localStorage).
  let timer: number | undefined
  workspace.$subscribe(
    () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => workspace.persistToLocalStorage(), 300)
    },
    { deep: true },
  )
})
</script>

<template>
  <div class="app">
    <header class="app-bar">
      <span class="app-name">PerfDraw</span>
      <FileMenu />
    </header>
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

.app-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  background: #2b2b33;
  border-bottom: 1px solid rgba(0, 0, 0, 0.25);
}

.app-name {
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
</style>