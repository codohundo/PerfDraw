<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

const workspace = useWorkspaceStore()

// --- Inline rename: click a tab's name to edit it (the same pattern as the
// component list's instance-name editor) ---

/** The design being renamed, or null when no tab is editing. */
const editingId = ref<number | null>(null)
const editValue = ref('')
/** The tab's title when editing started, for Escape to restore. */
let editOriginal = ''
/** The open editor's input, focused once when it swaps in. */
const editInput = ref<HTMLInputElement | null>(null)

function startEdit(design: { id: number; title: string }, event: Event): void {
  // The press must not reach the tab itself — but activating the tab being
  // renamed is exactly what we want, so do it here and stop the click.
  event.stopPropagation()
  workspace.setActive(design.id)
  editOriginal = design.title
  editValue.value = design.title
  editingId.value = design.id
  // Focus and select-all once the editor has swapped in. The ref lives
  // inside a v-for, so Vue hands over an array — even though only one tab
  // edits at a time.
  void nextTick(() => {
    const el = editInput.value as HTMLInputElement[] | HTMLInputElement | null
    const input = Array.isArray(el) ? el[0] : el
    input?.focus()
    input?.select()
  })
}

function onEditInput(event: Event): void {
  editValue.value = (event.target as HTMLInputElement).value
}

function onEditKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    ;(event.target as HTMLInputElement).blur()
  } else if (event.key === 'Escape') {
    editValue.value = editOriginal
    ;(event.target as HTMLInputElement).blur()
  }
}

/** Blur ends the edit: commit the typed title, or leave the old one when
 *  it's empty or unchanged (a tab needs something to read). */
function endEdit(): void {
  const id = editingId.value
  editingId.value = null
  if (id === null) return
  const title = editValue.value.trim()
  if (title && title !== editOriginal) workspace.renameDesign(id, title)
}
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
      <span
        v-if="editingId !== design.id"
        class="tab-title"
        title="Click to rename this design"
        @click="startEdit(design, $event)"
      >
        {{ design.title }}
      </span>
      <input
        v-else
        ref="editInput"
        class="tab-title tab-edit"
        :value="editValue"
        aria-label="Design name"
        @input="onEditInput"
        @keydown="onEditKeydown"
        @blur="endEdit"
        @click.stop
      />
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

/* The inline editor that replaces the title while renaming: same box, but
   the ellipsis clipping gives way to a readable, editable field. */
.tab-edit {
  min-width: 48px;
  background: #1e1e24;
  border: 1px solid rgba(120, 160, 255, 0.6);
  border-radius: 4px;
  color: #fff;
  font-size: 13px;
  font-family: inherit;
  padding: 1px 4px;
}

.tab-edit:focus {
  outline: none;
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