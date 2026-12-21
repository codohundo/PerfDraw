<script setup lang="ts">
import { ref } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()
const open = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

function save(): void {
  workspace.saveToFile()
  open.value = false
}

function pickFile(): void {
  fileInput.value?.click()
  open.value = false
}

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const text = await file.text()
  if (
    workspace.designs.length > 0 &&
    !window.confirm('Replace the current workspace with the designs from this file?')
  ) {
    input.value = ''
    return
  }
  try {
    workspace.loadLayout(text)
  } catch (err) {
    window.alert(err instanceof Error ? err.message : 'Could not open that file.')
  }
  input.value = ''
}
</script>

<template>
  <div class="file-menu">
    <button class="file-button" @click="open = !open">File</button>

    <template v-if="open">
      <div class="overlay" @click="open = false"></div>
      <div class="dropdown" role="menu">
        <button role="menuitem" @click="workspace.addDesign(); open = false">
          New design
        </button>
        <button role="menuitem" @click="save">Save layout…</button>
        <button role="menuitem" @click="pickFile">Open layout…</button>
      </div>
    </template>

    <input
      ref="fileInput"
      type="file"
      accept=".json,application/json"
      hidden
      @change="onFileChosen"
    />
  </div>
</template>

<style scoped>
.file-menu {
  position: relative;
}

.file-button {
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
  padding: 4px 10px;
  cursor: pointer;
  border-radius: 4px;
}

.file-button:hover {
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
  display: flex;
  flex-direction: column;
  min-width: 150px;
  padding: 4px;
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}

.dropdown button {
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

.dropdown button:hover {
  background: rgba(255, 255, 255, 0.12);
}
</style>