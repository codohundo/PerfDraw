import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  DEFAULT_WIRE_COLOR,
  DEFAULT_WIRE_ROUTING,
  DEFAULT_WIRE_SIZE,
  WIRE_PALETTE,
  WIRE_SIZES,
  type WireRouting,
  type WireSize,
} from '../model/wire'

/**
 * Shared UI state: which top-level menu is open (opening one closes the
 * others) plus the wire tool defaults (Stories 6.2/6.3) applied to newly
 * drawn wires. The wire defaults are a tool preference, not design content,
 * so they live in their own localStorage key and survive across designs.
 */

const WIRE_DEFAULTS_KEY = 'perfdraw:wire-defaults'

interface StoredWireDefaults {
  color: string
  size: WireSize
  routing: WireRouting
}

function loadWireDefaults(): StoredWireDefaults {
  const fallback: StoredWireDefaults = {
    color: DEFAULT_WIRE_COLOR,
    size: DEFAULT_WIRE_SIZE,
    routing: DEFAULT_WIRE_ROUTING,
  }
  try {
    const raw = localStorage.getItem(WIRE_DEFAULTS_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw) as Partial<StoredWireDefaults> | null
    if (!p || typeof p !== 'object') return fallback
    return {
      color: typeof p.color === 'string' && p.color in WIRE_PALETTE ? p.color : fallback.color,
      size:
        typeof p.size === 'string' && p.size in WIRE_SIZES ? (p.size as WireSize) : fallback.size,
      routing: p.routing === 'manhattan' ? 'manhattan' : fallback.routing,
    }
  } catch {
    return fallback
  }
}

export const useUiStore = defineStore('ui', () => {
  const activeMenu = ref<string | null>(null)

  function setActiveMenu(key: string | null): void {
    activeMenu.value = key
  }

  // Story 7.3: the net list side panel. A view preference for this session;
  // it is not design content, so it is not persisted.
  const netPanelOpen = ref(false)

  function toggleNetPanel(): void {
    netPanelOpen.value = !netPanelOpen.value
  }

  // Story 7.3: which net is highlighted (netKey), shared by the board panes
  // and the net list panel so hovering lights up both directions at once.
  const hoverNetKey = ref<string | null>(null)

  function setHoverNetKey(key: string | null): void {
    hoverNetKey.value = key
  }

  const stored = loadWireDefaults()
  const wireColor = ref<string>(stored.color)
  const wireSize = ref<WireSize>(stored.size)
  const wireRouting = ref<WireRouting>(stored.routing)

  function saveWireDefaults(): void {
    try {
      const payload: StoredWireDefaults = {
        color: wireColor.value,
        size: wireSize.value,
        routing: wireRouting.value,
      }
      localStorage.setItem(WIRE_DEFAULTS_KEY, JSON.stringify(payload))
    } catch {
      // Storage unavailable — the preference just won't persist.
    }
  }

  function setWireColor(color: string): void {
    if (!(color in WIRE_PALETTE)) return
    wireColor.value = color
    saveWireDefaults()
  }

  function setWireSize(size: WireSize): void {
    if (!(size in WIRE_SIZES)) return
    wireSize.value = size
    saveWireDefaults()
  }

  function setWireRouting(routing: WireRouting): void {
    wireRouting.value = routing
    saveWireDefaults()
  }

  return {
    activeMenu,
    setActiveMenu,
    netPanelOpen,
    toggleNetPanel,
    hoverNetKey,
    setHoverNetKey,
    wireColor,
    wireSize,
    wireRouting,
    setWireColor,
    setWireSize,
    setWireRouting,
  }
})