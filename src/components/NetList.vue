<script setup lang="ts">
import { computed } from 'vue'
import { useDesignNets, type NetRow } from '../composables/useDesignNets'
import { netClosureKeys } from '../model/nets'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The net list (Story 7.3): always visible at the bottom of the left toolbar,
 * taking about a third of the toolbar's height and scrolling when the list is
 * longer. Every net of the active design with its editable name and its
 * copper as pairs of soldered points — pin labels where pads carry pins, a
 * red X for bare joints; mid-span pins split a wire into two pairs and via
 * corners where the wire keeps going are not shown (electrical junctions
 * only). Hovering a row highlights that net — and every net connected to it
 * through a shared pad (Story 12.6) — on both board panes, and hovering a net
 * on the board lights its row and its connected rows here. Multi-board
 * designs get one block per board plus a "Cross-board" block. Clicking a row pins/unpins the
 * net (Story 8.5): the pin highlights it on the board and makes it the Delete
 * key's target — the whole net goes with one press.
 */
const { rows, setName } = useDesignNets()
const ui = useUiStore()
const workspace = useWorkspaceStore()

// Story 7.5/12.8: the "filter" checkbox (persisted, default on — Story 12.8)
// hides nets that have nothing soldered to them. Two cases: as before, nets
// with no soldered joint — a joint is where TWO copper ends meet, a pad touched
// through a via tip is not soldered, and a pin sits ON its pad so the two views
// are maxed, not summed (an isolated pin is ONE point, hidden; two wires
// crossing at one pin-carrying pad are two points on one pad, kept); and as of
// Story 12.8, nets that are only untouched template copper — an empty
// breadboard strip or bus with no wire or pin soldered in. The moment a wire or
// a placed pin solders to a strip, it appears. Display only: hidden nets stay
// in the design, still export and still highlight.
const visibleRows = computed(() =>
  ui.netFilter
    ? rows.value.filter((r) => {
        // Story 12.8: untouched template copper — no wire and no pin.
        const untouchedTemplate =
          r.net.wireIds.length === 0 && r.net.pins.length === 0
        // Story 7.5: no soldered joint.
        const noJoint =
          Math.max(r.net.pins.length, r.net.pads.filter((p) => !p.via).length) < 2
        return !untouchedTemplate && !noJoint
      })
    : rows.value,
)

interface NetBlock {
  /**
   * The board's name titles the block. Empty on a single-board design —
   * there the global "Nets" header is the only title, and the list reads
   * exactly like the flat one did.
   */
  title: string
  rows: NetRow[]
  /** Story 12.6: the cross-board block — its empty message differs. */
  cross: boolean
}

/**
 * Story 12.7: one block per board, in board order, each titled with the
 * board's name — the filter still applies across all of them (a hidden net
 * is hidden on its board's block too).
 *
 * Story 12.6: multi-board designs add a "Cross-board" block after the
 * boards' — the design's single cross-board net list. A single-board design
 * has no cross-board wires, hence no cross block.
 */
const blocks = computed<NetBlock[]>(() => {
  const design = workspace.activeDesign
  if (!design) return []
  if (design.boards.length <= 1) {
    return [{ title: '', rows: visibleRows.value, cross: false }]
  }
  const out: NetBlock[] = design.boards.map((b, i) => ({
    title: b.name || design.title,
    rows: visibleRows.value.filter((r) => r.boardIndex === i),
    cross: false,
  }))
  out.push({
    title: 'Cross-board',
    rows: visibleRows.value.filter((r) => r.boardIndex === -1),
    cross: true,
  })
  return out
})

/**
 * Epic 8 (Story 8.3): a pinned wire keeps its net's row highlighted; a net
 * pinned from its own row (Story 8.5) highlights itself. With a
 * multi-selection (Story 8.4) the first net-shaped entry wins.
 */
const pinnedNetKey = computed(() => {
  for (const p of ui.pinned) {
    if (p.kind === 'net') return p.id
  }
  for (const p of ui.pinned) {
    if (p.kind !== 'wire') continue
    const row = rows.value.find((r) => r.net.wireIds.includes(p.id))
    if (row) return row.key
  }
  return null
})

/**
 * Story 12.6: the rows that light up — the hovered net's (or the pinned
 * net's) whole closure: every net electrically connected to it through a
 * shared soldered pad, transitively, across boards. The same closure the
 * board panes highlight, computed over the one shared net list.
 */
const hiKeys = computed(() => {
  const key = ui.hoverNetKey ?? pinnedNetKey.value
  if (!key) return new Set<string>()
  return netClosureKeys(rows.value.map((r) => r.net), key)
})
</script>

<template>
  <section class="net-list" aria-label="Net list">
    <div class="net-head">
      <span class="net-title">Nets</span>
      <span class="net-count">{{ visibleRows.length }}</span>
      <!-- Story 7.5/12.8: right-justified filter — label first, checkbox to
           its right. Persisted via the ui store (Story 12.8). -->
      <label class="net-filter">
        filter
        <input
          type="checkbox"
          :checked="ui.netFilter"
          aria-label="Filter out nets with no soldered joints or untouched template copper"
          @change="ui.setNetFilter(($event.target as HTMLInputElement).checked)"
        />
      </label>
    </div>

    <!-- Story 12.7: one scrollable area holding a block per board (a
         single-board design gets one untitled block — the list reads as it
         always did). Each block: the board's name, its net count, its rows. -->
    <div class="net-scroll">
      <template v-for="(block, bi) in blocks" :key="bi">
        <div v-if="block.title" class="net-block-head" :class="{ stacked: bi > 0 }">
          <span class="net-block-title">{{ block.title }}</span>
          <span class="net-count">{{ block.rows.length }}</span>
        </div>

        <p v-if="block.rows.length === 0" class="net-empty">
          {{ block.cross
            ? 'No cross-board nets yet.'
            : block.title
              ? 'No nets on this board yet.'
              : rows.length === 0
                ? 'No nets yet. Draw a wire between two points to create one.'
                : 'No nets match the filter.' }}
        </p>

        <ul v-else class="net-rows">
          <li
            v-for="row in block.rows"
            :key="row.key"
            class="net-row"
            :class="{ active: hiKeys.has(row.key) }"
            @mouseenter="ui.setHoverNetKey(row.key)"
            @mouseleave="ui.setHoverNetKey(null)"
            @click="ui.togglePinned({ kind: 'net', id: row.key }, $event.ctrlKey || $event.metaKey)"
          >
            <input
              class="net-name"
              :value="row.name"
              spellcheck="false"
              aria-label="Net name"
              @click.stop
              @change="setName(row.key, ($event.target as HTMLInputElement).value.trim())"
            />
            <span class="net-points">
              <template v-if="row.segments.length">
                <span v-for="(seg, i) in row.segments" :key="i">(<span :class="{ bare: seg.a === null }">{{ seg.a ?? 'X' }}</span>,<span :class="{ bare: seg.b === null }">{{ seg.b ?? 'X' }}</span>)</span>
              </template>
              <template v-else>No soldered junctions</template>
            </span>
          </li>
        </ul>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* The bottom third of the toolbar (Story 9.1 tweak); rows scroll when the
   list is longer. */
.net-list {
  flex: 0 0 33%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.net-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 4px;
}

.net-title {
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.net-count {
  color: rgba(255, 255, 255, 0.5);
  font-size: 10px;
}

/* Story 7.5: "filter" label with the checkbox to its right, pushed to the
   right edge of the title row. */
.net-filter {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: rgba(255, 255, 255, 0.55);
  font-size: 10px;
  cursor: pointer;
}

.net-filter input {
  accent-color: #7896ff;
}

.net-empty {
  margin: 0;
  padding: 0 2px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  line-height: 1.5;
}

/* Story 12.7: the scrollable area below the fixed header — it holds every
   board's block, so one scrollbar serves the whole list. */
.net-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

/* Story 12.7: a board's block title — quieter than the global "Nets"
   header, with the board's net count beside it. Blocks after the first get
   a hairline above. */
.net-block-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 2px;
}

.net-block-head.stacked {
  margin-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 6px;
}

.net-block-title {
  color: rgba(255, 255, 255, 0.75);
  font-size: 11px;
  font-weight: 600;
}

.net-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.net-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border-radius: 5px;
  border: 1px solid transparent;
  cursor: pointer;
}

.net-row.active {
  background: rgba(120, 150, 255, 0.18);
  border-color: rgba(120, 150, 255, 0.5);
}

.net-name {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 11px;
  padding: 3px 5px;
}

.net-name:focus {
  outline: 1px solid rgba(255, 255, 255, 0.4);
}

.net-points {
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  padding: 0 2px;
  word-break: break-all;
}

/* A bare soldered joint: the segment end carries no pin (net list tweak). */
.bare {
  color: #e5484d;
  font-weight: 600;
}
</style>