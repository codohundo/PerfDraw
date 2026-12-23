<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useLibraryStore } from '../stores/library'
import { useEditorStore } from '../stores/editor'
import ComponentEditor from './ComponentEditor.vue'

/**
 * Story 4.5: the library manager — every part in the library (tombstones
 * included, marked) with a Delete action. Deleting removes the part from the
 * top menus and leaves a tombstone: placed instances keep working (Story
 * 4.6), exports record the deletion (Story 4.3), and a later import carrying
 * the part active brings it back (Story 4.4).
 *
 * Story 10.6: each row also carries an Edit action opening the component
 * editor on that part (GUID kept); the editor renders on top of this dialog.
 */
const emit = defineEmits<{ (e: 'close'): void }>()
const library = useLibraryStore()
const editor = useEditorStore()

/** Escape closes the dialog, matching the app's other overlays. */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

interface LibRow {
  guid: string
  name: string
  category: string
  pinCount: number
  deleted: boolean
}

const rows = computed<LibRow[]>(() =>
  [...library.components]
    .map((c) => ({
      guid: c.guid,
      name: c.name,
      category: c.category.join(' / ') || '(Uncategorized)',
      pinCount: c.pins.length,
      deleted: c.deleted,
    }))
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    ),
)

function remove(row: LibRow): void {
  const where = row.category ? ` (${row.category})` : ''
  if (!window.confirm(`Delete "${row.name}"${where} from the library?\n\nPlaced instances stay on your designs, marked deleted.`)) {
    return
  }
  library.deleteComponent(row.guid)
}

/** Story 10.6: open this part in the component editor (keeps its GUID). */
function edit(row: LibRow): void {
  editor.openExisting(row.guid)
}
</script>

<template>
  <div class="overlay" @click="emit('close')">
    <div class="dialog" role="dialog" aria-label="Manage library" @click.stop>
      <div class="head">
        <span class="title">Library</span>
        <span class="count">{{ rows.length }}</span>
        <button class="close" aria-label="Close" @click="emit('close')">✕</button>
      </div>

      <ul class="rows">
        <li v-for="row in rows" :key="row.guid" class="row" :class="{ gone: row.deleted }">
          <div class="info">
            <span class="name">{{ row.name }}</span>
            <span class="meta">{{ row.category }} · {{ row.pinCount }} {{ row.pinCount === 1 ? 'pin' : 'pins' }}</span>
          </div>
          <span v-if="row.deleted" class="tag">deleted</span>
          <button class="edit" title="Edit in the component editor" @click="edit(row)">
            Edit
          </button>
          <button
            v-if="!row.deleted"
            class="del"
            title="Delete from the library"
            @click="remove(row)"
          >
            Delete
          </button>
        </li>
      </ul>

      <p class="hint">
        Deleted parts leave the menus but keep their tombstone: placed instances stay usable and
        exports stay in sync. Re-import the part as active to bring it back.
      </p>
    </div>

    <!-- Story 10.6: the editor opens on top of the manager; saving updates
         the library (and this list) in place. -->
    <ComponentEditor v-if="editor.open" @close="editor.close()" />
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.dialog {
  width: 420px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  background: #2b2b33;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
  padding: 10px;
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 4px 8px;
}

.title {
  color: #fff;
  font-size: 14px;
  font-weight: 600;
}

.count {
  color: rgba(255, 255, 255, 0.5);
  font-size: 11px;
}

.close {
  margin-left: auto;
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 13px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.close:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 6px;
  border-radius: 5px;
  border: 1px solid transparent;
}

.row:hover {
  background: rgba(255, 255, 255, 0.06);
}

.row.gone .name,
.row.gone .meta {
  color: rgba(255, 255, 255, 0.35);
}

.info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.name {
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.meta {
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
}

.tag {
  margin-left: auto;
  color: #e5484d;
  font-size: 10px;
  border: 1px solid rgba(229, 72, 77, 0.5);
  border-radius: 4px;
  padding: 1px 5px;
}

.del {
  margin-left: auto;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  padding: 3px 8px;
  cursor: pointer;
}

.del:hover {
  background: rgba(229, 72, 77, 0.2);
  border-color: rgba(229, 72, 77, 0.6);
  color: #fff;
}

/* Story 10.6: open the part in the component editor. Sits left of Delete on
   active rows; on tombstoned rows (no Delete) it hugs the right edge. */
.edit {
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 5px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  padding: 3px 8px;
  cursor: pointer;
}

.edit:hover {
  background: rgba(120, 160, 255, 0.2);
  border-color: rgba(120, 160, 255, 0.6);
  color: #fff;
}

.tag + .edit {
  margin-left: auto;
}

.hint {
  margin: 8px 4px 0;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  line-height: 1.5;
}
</style>