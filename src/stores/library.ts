import { defineStore } from 'pinia'
import manifest from 'virtual:library-manifest'
import {
  normalizeComponent,
  type LibraryComponent,
  type LibraryFile,
} from '../model/component'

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
    /** Component picked from the menu, awaiting placement (next chunk). */
    pendingGuid: null as string | null,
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
      this.components = [...byGuid.values()]
      this.loaded = true
    },

    setPending(guid: string | null): void {
      this.pendingGuid = guid
    },
  },
})