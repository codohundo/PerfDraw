<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { useLibraryStore } from '../stores/library'
import { useEditorStore } from '../stores/editor'
import LibraryManager from './LibraryManager.vue'
import ComponentEditor from './ComponentEditor.vue'
import { useDesignNets } from '../composables/useDesignNets'
import { netListSectionsText } from '../model/nets'

const workspace = useWorkspaceStore()
const ui = useUiStore()
const library = useLibraryStore()
const editor = useEditorStore()
const { exportSections } = useDesignNets()
const open = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
/** Story 4.4: separate picker for library imports. */
const libraryInput = ref<HTMLInputElement | null>(null)
/** Story 4.5: the manage-library dialog. */
const managerOpen = ref(false)

// A different top-level menu opening closes this one (and vice versa).
watch(
  () => ui.activeMenu,
  (key) => {
    if (key !== null && key !== 'file') open.value = false
  },
)

function toggle(): void {
  open.value = !open.value
  ui.setActiveMenu(open.value ? 'file' : null)
}

function close(): void {
  open.value = false
  if (ui.activeMenu === 'file') ui.setActiveMenu(null)
}

function save(): void {
  workspace.saveToFile()
  close()
}

/** Story 7.2: download the active design's net list as plain text. */
function exportNetList(): void {
  const design = workspace.activeDesign
  if (!design) return
  // Story 12.6: the export is one titled section per board — the board's
  // name, its nets — plus a "Cross-board" section for the design's
  // cross-board nets; the title leads each section and a blank line
  // separates sections. Story 12.8: untouched template copper stays skipped
  // (an empty strip or bus has nothing to list); the net-list filter stays
  // display-only.
  const text = netListSectionsText(exportSections.value)
  const blob = new Blob([text ? `${text}\n` : ''], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${design.title.replace(/[^\w-]+/g, '-')}-netlist.txt`
  link.click()
  URL.revokeObjectURL(url)
  close()
}

function pickFile(): void {
  fileInput.value?.click()
  close()
}

/** Story 4.3: download the whole library — tombstones included. */
function exportLibrary(): void {
  const blob = new Blob([`${JSON.stringify(library.exportLibrary(), null, 2)}\n`], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'perfdraw-library.json'
  link.click()
  URL.revokeObjectURL(url)
  close()
}

function pickLibraryFile(): void {
  libraryInput.value?.click()
  close()
}

/** Story 4.4: merge a library file into the current library, latest-wins. */
async function onLibraryChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const text = await file.text()
  try {
    const r = library.importLibrary(text)
    const parts: string[] = []
    if (r.added > 0) parts.push(`${r.added} added`)
    if (r.updated > 0) parts.push(`${r.updated} updated`)
    if (r.skipped > 0) parts.push(`${r.skipped} already identical`)
    const otherInvalid = r.invalid - r.missingName.length
    if (otherInvalid > 0) parts.push(`${otherInvalid} invalid (rejected)`)
    let message =
      parts.length > 0
        ? `Library import: ${parts.join(', ')}.`
        : r.missingName.length > 0
          ? 'Library import: nothing imported.'
          : 'Library import: nothing to do — the file matches the library.'
    // The part name is mandatory: components rejected for missing it get
    // their own section, listed by GUID so the file can be fixed.
    if (r.missingName.length > 0) {
      message += `\n\nRejected — missing part name (${r.missingName.length}):\n${r.missingName
        .map((g) => `  • ${g}`)
        .join('\n')}`
    }
    window.alert(message)
  } catch (err) {
    window.alert(err instanceof Error ? err.message : 'Could not import that file.')
  }
  input.value = ''
}

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const text = await file.text()
  try {
    // Import adds the file's designs as new tabs — nothing open is
    // replaced, so there is nothing to confirm.
    workspace.importDesigns(text)
  } catch (err) {
    window.alert(err instanceof Error ? err.message : 'Could not import that file.')
  }
  input.value = ''
}
</script>

<template>
  <div class="file-menu">
    <button class="file-button" @click="toggle">File</button>

    <template v-if="open">
      <div class="overlay" @click="close"></div>
      <div class="dropdown" role="menu">
        <button role="menuitem" @click="workspace.addDesign(); close()">
          New design
        </button>
        <!-- Story 12.6: a second (and further) board for the active design,
             stacked one pad above the topmost board. -->
        <button
          role="menuitem"
          :disabled="!workspace.activeDesign"
          @click="workspace.addBoard(); close()"
        >
          Add board
        </button>
        <button
          role="menuitem"
          :disabled="!workspace.activeDesign"
          @click="save"
        >
          Export layout…
        </button>
        <button role="menuitem" @click="pickFile">Import layout…</button>
        <button role="menuitem" :disabled="!workspace.activeDesign" @click="exportNetList">
          Export net list…
        </button>
        <button role="menuitem" @click="exportLibrary">Export library…</button>
        <button role="menuitem" @click="pickLibraryFile">Import library…</button>
        <button role="menuitem" @click="managerOpen = true; close()">Manage library…</button>
        <button role="menuitem" @click="editor.openNew(); close()">New component…</button>
      </div>
    </template>

    <LibraryManager v-if="managerOpen" @close="managerOpen = false" />
    <!-- One editor window at a time: while the manager is open it hosts the
         editor itself, so this instance stays out of the way (two mounted
         copies would stack, and their same-named radio groups interfere). -->
    <ComponentEditor v-if="editor.open && !managerOpen" @close="editor.close()" />

    <input
      ref="fileInput"
      type="file"
      accept=".json,application/json"
      hidden
      @change="onFileChosen"
    />
    <input
      ref="libraryInput"
      type="file"
      accept=".json,application/json"
      hidden
      @change="onLibraryChosen"
    />
  </div>
</template>

<style scoped>
.file-menu {
  position: relative;
}

.file-button {
  /* Above the click-away overlays so switching from another open menu
     to File takes a single click. */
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

.dropdown button:disabled {
  opacity: 0.4;
  cursor: default;
}

.dropdown button:disabled:hover {
  background: none;
}
</style>