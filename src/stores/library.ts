import { defineStore } from 'pinia'
import manifest from 'virtual:library-manifest'
import {
  normalizeComponent,
  partNameOf,
  type LibraryComponent,
  type LibraryFile,
  type LibraryFileComponent,
} from '../model/component'

/**
 * Stories 4.3/4.4: library export/import. The bundled files are read-only
 * release content, so anything the user imports (or deletes — Story 4.5) is
 * kept as a per-GUID override in localStorage and re-applied on top of the
 * bundle at every load: the most recently imported definition always wins,
 * including deleted/active status, so deletions and resurrections survive
 * reloads and propagate between library copies.
 */
const OVERRIDES_KEY = 'perfdraw:library-overrides'

type Overrides = Record<string, LibraryComponent>

function loadOverrides(): Overrides {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Overrides = {}
    for (const [guid, value] of Object.entries(parsed as Record<string, unknown>)) {
      const comp = normalizeComponent(value as LibraryFileComponent)
      if (comp && comp.guid === guid) out[guid] = comp
    }
    return out
  } catch {
    return {}
  }
}

function saveOverrides(overrides: Overrides): void {
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides))
  } catch {
    // Storage unavailable — the import just won't survive a reload.
  }
}

/** One node of the dynamically generated top menu tree (Story 4.2). */
export interface MenuNode {
  key: string
  label: string
  children: MenuNode[]
  components: LibraryComponent[]
}

function buildTree(components: LibraryComponent[]): MenuNode[] {
  const roots: MenuNode[] = []
  const nodeFor = (path: string[], level: MenuNode[]): MenuNode => {
    const [head, ...rest] = path
    let node = level.find((n) => n.label === head)
    if (!node) {
      node = { key: path.join('/'), label: head, children: [], components: [] }
      level.push(node)
    }
    return rest.length > 0 ? nodeFor(rest, node.children) : node
  }
  for (const comp of components) {
    const path = comp.category.length > 0 ? comp.category : ['(Uncategorized)']
    nodeFor(path, roots).components.push(comp)
  }
  return roots
}

/**
 * The in-memory component library (Story 4.1): loaded from every JSON file
 * in the library folder, merged by GUID. Deleted parts stay in the model as
 * tombstones (Story 4.5) but never reach the menus.
 */
export const useLibraryStore = defineStore('library', {
  state: () => ({
    components: [] as LibraryComponent[],
    loaded: false,
    /** Component picked from the menu, awaiting placement (Story 5.3). */
    pendingGuid: null as string | null,
    /**
     * Stories 4.3–4.5: user-owned definitions keyed by GUID, applied over
     * the bundled files at every load (Story 4.4's latest-wins rule).
     */
    overrides: loadOverrides() as Overrides,
  }),

  getters: {
    visibleComponents: (state) => state.components.filter((c) => !c.deleted),
    pendingComponent: (state) =>
      state.components.find((c) => c.guid === state.pendingGuid && !c.deleted) ?? null,
    menuTree(): MenuNode[] {
      return buildTree(this.visibleComponents)
    },
  },

  actions: {
    /** Fetch and merge every library file listed in the build-time manifest. */
    async loadBundled(): Promise<void> {
      if (this.loaded) return
      const results = await Promise.allSettled(
        manifest.map((url) => fetch(url).then((r) => r.json()) as Promise<LibraryFile>),
      )
      const byGuid = new Map<string, LibraryComponent>()
      for (const result of results) {
        if (result.status !== 'fulfilled') continue
        for (const raw of result.value.components ?? []) {
          const comp = normalizeComponent(raw)
          if (comp) byGuid.set(comp.guid, comp)
        }
      }
      // Imported definitions (and tombstones) win over the bundle — Story
      // 4.4's latest-wins rule, reapplied on every load.
      for (const comp of Object.values(this.overrides)) byGuid.set(comp.guid, comp)
      this.components = [...byGuid.values()]
      this.loaded = true
    },

    setPending(guid: string | null): void {
      this.pendingGuid = guid
    },

    /**
     * Story 4.5: delete a component from the library — it leaves the top
     * menus (visibleComponents filters tombstones) but keeps its entry as a
     * tombstone, never purged. The tombstone is recorded as an override, so
     * the deletion survives reloads and exports mark the part deleted (Story
     * 4.3), hiding it on other machines' toolbars. Placed instances keep
     * working (Story 4.6); only new placements stop. Returns false when the
     * part is unknown or already deleted.
     */
    deleteComponent(guid: string): boolean {
      const index = this.components.findIndex((c) => c.guid === guid)
      if (index === -1) return false
      const current = this.components[index]
      if (current.deleted) return false
      const tombstone = { ...current, deleted: true }
      this.components[index] = tombstone
      this.overrides[guid] = tombstone
      saveOverrides(this.overrides)
      return true
    },

    /**
     * Epic 10, Story 10.5/10.6: write one component into the library — an
     * existing GUID is updated in place (the part keeps its identity, so
     * placed instances follow the edit), a new GUID is appended. The entry
     * is recorded as an override like an import, so editor changes survive
     * reloads and travel in exports. Saving resurrects a tombstoned part.
     */
    upsertComponent(comp: LibraryComponent): void {
      const index = this.components.findIndex((c) => c.guid === comp.guid)
      if (index === -1) this.components.push(comp)
      else this.components[index] = comp
      this.overrides[comp.guid] = comp
      saveOverrides(this.overrides)
    },

    /**
     * Story 4.3: the whole library as one JSON document — every component
     * including tombstones, so a deletion survives export/import cycles and
     * hides the part on other machines' toolbars.
     */
    exportLibrary(): LibraryFile {
      return { components: this.components.map((c) => ({ ...c })) }
    },

    /**
     * Story 4.4: merge a library JSON file into the current library —
     * identical parts (same GUID, same definition) are skipped, different
     * definitions overwrite, unknown GUIDs are added, and deleted/active
     * status resolves latest-wins. Every imported component becomes an
     * override, so the merged state survives reloads. Components that fail
     * validation (Story 4.1's rules) are rejected with a console warning
     * (inside normalizeComponent) and counted as invalid; a missing part name
     * (mandatory) is rejected into its own list so the caller can report
     * exactly which components were refused for it. Throws on a malformed
     * file; the caller reports.
     */
    importLibrary(text: string): {
      added: number
      updated: number
      skipped: number
      invalid: number
      missingName: string[]
    } {
      const parsed = JSON.parse(text) as LibraryFile
      if (!parsed || !Array.isArray(parsed.components)) {
        throw new Error('That file is not a PerfDraw library (no components list).')
      }
      const result = { added: 0, updated: 0, skipped: 0, invalid: 0, missingName: [] as string[] }
      const next = [...this.components]
      const byGuid = new Map(next.map((c) => [c.guid, c] as const))
      for (const raw of parsed.components) {
        // The part name is mandatory: a component missing it is rejected —
        // and listed separately so the import result can name the culprit.
        if (partNameOf(raw) === null) {
          const guid = raw && typeof raw.guid === 'string' && raw.guid ? raw.guid : '(no GUID)'
          result.missingName.push(guid)
          result.invalid += 1
          continue
        }
        const comp = normalizeComponent(raw)
        if (!comp) {
          result.invalid += 1
          continue
        }
        const existing = byGuid.get(comp.guid)
        if (existing && JSON.stringify(existing) === JSON.stringify(comp)) {
          // Same GUID, same definition — nothing to do.
          result.skipped += 1
          continue
        }
        if (existing) {
          next[next.indexOf(existing)] = comp
          result.updated += 1
        } else {
          next.push(comp)
          result.added += 1
        }
        byGuid.set(comp.guid, comp)
        // Latest-wins: the imported definition (deleted or not) is the
        // library's truth for that GUID from now on.
        this.overrides[comp.guid] = comp
      }
      this.components = next
      saveOverrides(this.overrides)
      return result
    },
  },
})