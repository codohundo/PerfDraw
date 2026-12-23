<script setup lang="ts">
import { onMounted } from 'vue'
import FileMenu from './components/FileMenu.vue'
import MenuBar from './components/MenuBar.vue'
import TabBar from './components/TabBar.vue'
import DesignView from './components/DesignView.vue'
import { useLibraryStore } from './stores/library'
import { useUiStore } from './stores/ui'
import { useWorkspaceStore } from './stores/workspace'

const workspace = useWorkspaceStore()
const library = useLibraryStore()
const ui = useUiStore()

onMounted(() => {
  // Story 4.1: pull in every JSON file from the library folder.
  void library.loadBundled()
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
      <FileMenu />
      <MenuBar />
      <!-- Epic 11: the right-hand group — the placing indicator, then the
           board-view toggle. The button names the mode you'd switch TO:
           "Single" while both panes show, "Both" in single-side view. -->
      <div class="bar-right">
        <div v-if="library.pendingComponent" class="pending">
          Placing: {{ library.pendingComponent.name }}
          <button aria-label="Cancel placement" @click="library.setPending(null)">×</button>
        </div>
        <button
          class="view-toggle"
          :title="
            ui.boardView === 'both'
              ? 'Show one side at a time (Ctrl+S)'
              : 'Show both sides side by side (Ctrl+B)'
          "
          @click="ui.setBoardView(ui.boardView === 'both' ? 'single' : 'both')"
        >
          {{ ui.boardView === 'both' ? 'Single' : 'Both' }}
        </button>
      </div>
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

.bar-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.pending {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.75);
}

.pending button {
  border: none;
  background: none;
  color: inherit;
  font-size: 14px;
  cursor: pointer;
  padding: 0 4px;
  border-radius: 4px;
}

.pending button:hover {
  background: rgba(255, 255, 255, 0.15);
}

/* Epic 11: the board-view toggle — same shape as the menu-bar buttons. */
.view-toggle {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  padding: 3px 12px;
  border-radius: 5px;
  cursor: pointer;
}

.view-toggle:hover {
  background: rgba(255, 255, 255, 0.14);
}
</style>