import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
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
 * Application settings. `shiftToHighlight` (Epic 8) flips what a plain hover
 * highlights: unchecked highlights the whole net, checked highlights just the
 * segment under the cursor — holding Shift flips either way. The keyboard
 * shortcuts (Story 1.3) name the keys for Select mode, Wire mode, delete and
 * rotate/flip; all are user-configurable single keys with sensible defaults.
 * Persisted like the wire defaults.
 */
export interface ShortcutKeys {
  select: string
  wire: string
  delete: string
  rotate: string
}

/**
 * Which label fields draw on the board. Each is a settings checkbox: the
 * instance reference designator (Story 5.4), the part name along the bottom
 * edge, the pin numbers, and the pin names beside them. All on by default.
 */
export interface LabelSettings {
  refs: boolean
  partNames: boolean
  pinNumbers: boolean
  pinNames: boolean
}

export const DEFAULT_LABELS: LabelSettings = {
  refs: true,
  partNames: true,
  pinNumbers: true,
  pinNames: true,
}

export type LabelKey = keyof LabelSettings

interface StoredSettings {
  shiftToHighlight: boolean
  shortcuts: ShortcutKeys
  labels: LabelSettings
  /**
   * Story 12.8: the net list's filter checkbox. On (the default) hides nets
   * that are only untouched template copper — an empty breadboard strip or
   * bus with no wire or pin soldered in — plus, as before, nets with no
   * soldered joint. Persisted like the other settings; designs saved before
   * it existed load with it on.
   */
  netFilter: boolean
}

export const DEFAULT_SHORTCUTS: ShortcutKeys = {
  select: 's',
  wire: 'w',
  delete: 'd',
  rotate: 'r',
}

/** A shortcut is one printable character; anything else keeps the default. */
function shortcutOr(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && raw.length === 1 ? raw.toLowerCase() : fallback
}

function loadSettings(): StoredSettings {
  const fallback: StoredSettings = {
    shiftToHighlight: false,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    labels: { ...DEFAULT_LABELS },
    netFilter: true,
  }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw) as Partial<StoredSettings> | null
    if (!p || typeof p !== 'object') return fallback
    const s = (p.shortcuts ?? {}) as Partial<ShortcutKeys>
    const l = (p.labels ?? {}) as Partial<LabelSettings>
    return {
      shiftToHighlight: p.shiftToHighlight === true,
      // Story 12.8: the filter defaults to on; only an explicit false turns
      // it off, so designs saved before it existed load with it checked.
      netFilter: p.netFilter !== false,
      shortcuts: {
        select: shortcutOr(s.select, DEFAULT_SHORTCUTS.select),
        wire: shortcutOr(s.wire, DEFAULT_SHORTCUTS.wire),
        delete: shortcutOr(s.delete, DEFAULT_SHORTCUTS.delete),
        rotate: shortcutOr(s.rotate, DEFAULT_SHORTCUTS.rotate),
      },
      labels: {
        refs: l.refs === undefined ? DEFAULT_LABELS.refs : l.refs === true,
        partNames: l.partNames === undefined ? DEFAULT_LABELS.partNames : l.partNames === true,
        pinNumbers: l.pinNumbers === undefined ? DEFAULT_LABELS.pinNumbers : l.pinNumbers === true,
        pinNames: l.pinNames === undefined ? DEFAULT_LABELS.pinNames : l.pinNames === true,
      },
    }
  } catch {
    return fallback
  }
}

/**
 * What is selected/pinned on the board (Epic 8, Story 8.3). A net pin's id
 * is the net's stable key (netKey); nets are pinned from the net list rows
 * (Story 8.5 needs nets to be selectable so Delete can remove one).
 */
export interface BoardSelection {
  kind: 'wire' | 'component' | 'net'
  id: string
}

export const useUiStore = defineStore('ui', () => {
  const activeMenu = ref<string | null>(null)

  function setActiveMenu(key: string | null): void {
    activeMenu.value = key
  }

  // Story 9.1: the toolbar's bottom list area shows one section at a time —
  // 'none' (the active board tool's own settings: wire properties, or nothing
  // for Select) or 'settings' (board size, Story 9.4, plus the app preferences
  // that used to live in the PerfDraw menu, Story 8.1). The net list (Story
  // 7.3) is no longer a toolbar section — it lives in the always-visible
  // strip at the bottom of the window. Settings is one of three exclusive
  // states (Select / Wire / Settings): opening it bumps out of wire mode, so
  // board clicks while settings are open don't draw wires. Session-only, like
  // the hover state.
  const toolbarPanel = ref<'none' | 'settings'>('none')

  function openSettings(): void {
    toolbarPanel.value = 'settings'
    // The only other mode is select; bumping out of wire keeps board clicks
    // from drawing wires while the settings are open.
    mode.value = 'select'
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

  // Story 9.5: the component list's rows light up their component on both
  // board panes through this shared id — the same pattern as the net hover.
  // It rings pins rather than highlighting a net, so it is independent of
  // the two net-highlight targets above.
  const hoverComponentId = ref<string | null>(null)

  function setHoverComponentId(id: string | null): void {
    hoverComponentId.value = id
  }

  // Epic 8: whether Shift is currently held, so hovering can react while it
  // is pressed (session-only; refreshed by the board workspace's key
  // listeners).
  const shiftHeld = ref(false)

  function setShiftHeld(held: boolean): void {
    shiftHeld.value = held
  }

  // Epic 11: how the board is shown. 'both' is the classic side-by-side pair
  // of panes (top and bottom); 'single' shows one pane at a time under the
  // Top/Bottom tabs, which `singleSide` picks. Session-only view state, like
  // the toolbar panel and the hover state — the design itself is unaffected.
  const boardView = ref<'both' | 'single'>('both')
  const singleSide = ref<'top' | 'bottom'>('top')

  function setBoardView(v: 'both' | 'single'): void {
    boardView.value = v
  }

  function setSingleSide(s: 'top' | 'bottom'): void {
    singleSide.value = s
  }

  // Epic 8, Story 8.3: the pinned selection — kept highlighted after the
  // mouse moves away. Clicking another item swaps it; clicking empty space
  // clears it. Story 8.4: the selection is a LIST — Ctrl/Cmd-click adds or
  // removes items — and session-only, like the hover state.
  const pinned = ref<BoardSelection[]>([])

  /** Replace the whole selection (null clears it) — plain clicks pick one. */
  function setPinned(sel: BoardSelection | null): void {
    pinned.value = sel ? [sel] : []
  }

  /**
   * Click behaviour: a plain click toggles like before — same item unpins,
   * another item swaps the pin (replacing the whole selection). With Ctrl or
   * Cmd held the item toggles in or out of the selection, keeping the rest
   * (Story 8.4).
   */
  function togglePinned(sel: BoardSelection, additive = false): void {
    const isSame = (s: BoardSelection): boolean => s.kind === sel.kind && s.id === sel.id
    if (!additive) {
      pinned.value = pinned.value.some(isSame) ? [] : [sel]
      return
    }
    const i = pinned.value.findIndex(isSame)
    if (i === -1) pinned.value.push(sel)
    else pinned.value.splice(i, 1)
  }

  // The board mode (Epic 8): 'wire' draws wires on click (the historic
  // behaviour), 'select' clicks select/pin items instead. The toolbar's
  // Select/Wire tool buttons (Story 9.1) set it; Escape also returns to
  // select mode.
  const mode = ref<'wire' | 'select'>('wire')

  function setMode(m: 'wire' | 'select'): void {
    mode.value = m
  }

  /**
   * Story 9.1: picking a board tool sets the mode and clears the bottom list
   * area, so exactly one toolbar button is lit at a time.
   */
  function selectTool(tool: 'wire' | 'select'): void {
    mode.value = tool
    toolbarPanel.value = 'none'
    // Wire mode has no pinned selection — its clicks draw or tap into wires,
    // never pin. Entering it dismisses whatever select mode had pinned, so a
    // stale highlight doesn't linger over the drawing; the Wire button is
    // also how a user backs out of a pinned component.
    if (tool === 'wire') setPinned(null)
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

  // --- Settings ---
  const settings = loadSettings()
  const shiftToHighlight = ref<boolean>(settings.shiftToHighlight)
  // Story 12.8: the net list's filter checkbox, persisted (default on).
  const netFilter = ref<boolean>(settings.netFilter)

  // Story 1.3: configurable shortcuts. The board workspace's key handler
  // looks these up on every press; the settings section edits them.
  const shortcuts = reactive<ShortcutKeys>({ ...settings.shortcuts })

  // Label checkboxes (settings section): which label fields draw on the
  // board. Both panes and the component list read these live.
  const labels = reactive<LabelSettings>({ ...settings.labels })

  function saveSettings(): void {
    try {
      const payload: StoredSettings = {
        shiftToHighlight: shiftToHighlight.value,
        shortcuts: { ...shortcuts },
        labels: { ...labels },
        netFilter: netFilter.value,
      }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload))
    } catch {
      // Storage unavailable — the preference just won't persist.
    }
  }

  function setShiftToHighlight(on: boolean): void {
    shiftToHighlight.value = on
    saveSettings()
  }

  /** Story 12.8: flip the net list's filter checkbox; it persists. */
  function setNetFilter(on: boolean): void {
    netFilter.value = on
    saveSettings()
  }

  /** Flip one board-label checkbox; both panes redraw immediately. */
  function setLabelVisible(key: LabelKey, on: boolean): void {
    labels[key] = on
    saveSettings()
  }

  /** Story 1.3: rebind one shortcut; empty or multi-char picks are ignored. */
  function setShortcut(which: keyof ShortcutKeys, key: string): void {
    const k = key.trim().toLowerCase()
    if (k.length !== 1) return
    shortcuts[which] = k
    saveSettings()
  }

  return {
    activeMenu,
    setActiveMenu,
    toolbarPanel,
    openSettings,
    hoverNetKey,
    setHoverNetKey,
    hoverWireId,
    setHoverWireId,
    hoverComponentId,
    setHoverComponentId,
    shiftHeld,
    setShiftHeld,
    boardView,
    setBoardView,
    singleSide,
    setSingleSide,
    pinned,
    setPinned,
    togglePinned,
    mode,
    setMode,
    selectTool,
    wireColor,
    wireSize,
    wireRouting,
    setWireColor,
    setWireSize,
    setWireRouting,
    shiftToHighlight,
    setShiftToHighlight,
    netFilter,
    setNetFilter,
    shortcuts,
    setShortcut,
    labels,
    setLabelVisible,
  }
})