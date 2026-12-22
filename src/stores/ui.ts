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
const SETTINGS_KEY = 'perfdraw:settings'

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

/**
 * Application settings (PerfDraw menu). `shiftToHighlight` (Epic 8) flips
 * what a plain hover highlights: unchecked highlights the whole net, checked
 * highlights just the segment under the cursor — holding Shift flips either
 * way. Persisted like the wire defaults.
 */
interface StoredSettings {
  shiftToHighlight: boolean
}

function loadSettings(): StoredSettings {
  const fallback: StoredSettings = { shiftToHighlight: false }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw) as Partial<StoredSettings> | null
    if (!p || typeof p !== 'object') return fallback
    return {
      shiftToHighlight: p.shiftToHighlight === true,
    }
  } catch {
    return fallback
  }
}

/** What is selected/pinned on the board (Epic 8, Story 8.3). */
export interface BoardSelection {
  kind: 'wire' | 'component'
  id: string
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
    // The two highlight targets are mutually exclusive.
    if (key !== null) hoverWireId.value = null
  }

  // Epic 8: with "shift to highlight" on, a plain hover highlights just the
  // wire segment under the cursor (its id), instead of its whole net.
  const hoverWireId = ref<string | null>(null)

  function setHoverWireId(id: string | null): void {
    hoverWireId.value = id
    if (id !== null) hoverNetKey.value = null
  }

  // Epic 8: whether Shift is currently held, so hovering can react while it
  // is pressed (session-only; refreshed by the board workspace's key
  // listeners).
  const shiftHeld = ref(false)

  function setShiftHeld(held: boolean): void {
    shiftHeld.value = held
  }

  // Epic 8, Story 8.3: the pinned selection — kept highlighted after the
  // mouse moves away. Clicking another item swaps it; clicking empty space
  // clears it. Session-only, like the hover state.
  const pinned = ref<BoardSelection | null>(null)

  function setPinned(sel: BoardSelection | null): void {
    pinned.value = sel
  }

  /** Click toggles: same item unpins, another item swaps the pin. */
  function togglePinned(sel: BoardSelection): void {
    pinned.value =
      pinned.value && pinned.value.kind === sel.kind && pinned.value.id === sel.id
        ? null
        : sel
  }

  // The board mode (Epic 8): 'wire' draws wires on click (the historic
  // behaviour), 'select' clicks select/pin items instead. The Wire button in
  // the settings bar toggles it; Escape also returns to select mode.
  const mode = ref<'wire' | 'select'>('wire')

  function setMode(m: 'wire' | 'select'): void {
    mode.value = m
  }

  function toggleMode(): void {
    mode.value = mode.value === 'wire' ? 'select' : 'wire'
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

  // --- Settings (PerfDraw menu) ---
  const settings = loadSettings()
  const shiftToHighlight = ref<boolean>(settings.shiftToHighlight)

  function saveSettings(): void {
    try {
      const payload: StoredSettings = { shiftToHighlight: shiftToHighlight.value }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload))
    } catch {
      // Storage unavailable — the preference just won't persist.
    }
  }

  function setShiftToHighlight(on: boolean): void {
    shiftToHighlight.value = on
    saveSettings()
  }

  return {
    activeMenu,
    setActiveMenu,
    netPanelOpen,
    toggleNetPanel,
    hoverNetKey,
    setHoverNetKey,
    hoverWireId,
    setHoverWireId,
    shiftHeld,
    setShiftHeld,
    pinned,
    setPinned,
    togglePinned,
    mode,
    setMode,
    toggleMode,
    wireColor,
    wireSize,
    wireRouting,
    setWireColor,
    setWireSize,
    setWireRouting,
    shiftToHighlight,
    setShiftToHighlight,
  }
})