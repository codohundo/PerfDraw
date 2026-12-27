// PerfDraw breadboard template generator — writes src/templates/*.json.
//
// A breadboard is not a plain pad rectangle (Story 12.8): its tie points come
// in connected strips of five, the banks are split by a centre channel sized
// to straddle a DIP, and the power buses run in groups of five along the
// edges. The template supplies the hole coordinates AND the built-in
// connections (the groups computeNets unions up front), plus the render
// metadata for the channel groove and the bus rails.
//
// This is an IDEALISED layout on the 0.1" grid — the same measurement
// discipline as the Story 12.2 presets, but not a scan of any one physical
// board: it only has to read as a breadboard. Row layout across the 20-row
// height: 2 bus rows, 2-row gap, 5 tie rows (a-e), 2-row centre channel,
// 5 tie rows (f-j), 2-row gap, 2 bus rows. Full size is 63 tie columns,
// half size (MB-102 style) 31.
//
// Pure Node, no dependencies. Usage (from the repo root):
//   node scripts/make-breadboard-templates.mjs

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'templates')

// The 20 rows, top to bottom. Bus rails sit at the two edges (one + red, one
// - blue per edge); the tie banks are rows 4-8 (a-e) and 11-15 (f-j); rows
// 9-10 are the centre channel a DIP straddles (e at y=8 to f at y=11 is three
// pitches, 0.3", a standard DIP width).
const BUS_ROWS = [
  { y: 0, color: 'red' },
  { y: 1, color: 'blue' },
  { y: 18, color: 'red' },
  { y: 19, color: 'blue' },
]
const TIE_TOP = [4, 5, 6, 7, 8]
const TIE_BOTTOM = [11, 12, 13, 14, 15]
const CHANNEL = { y0: 9, y1: 10 }
const HEIGHT = 20

// Bus rails run in groups of five holes with a one-column gap between groups,
// centred on the board: the group count is computed to fit, and the leftover
// columns split evenly between the two ends (a two-column margin on the full
// size, one on the half size), so every group is a clean five.
const BUS_GROUP = 5
const BUS_GAP = 1

/** Hole coordinates + connection groups for one breadboard size. */
function buildTemplate(id, label, columns) {
  const pads = []
  const groups = []

  // Tie points: every column carries an a-e strip and an f-j strip, each a
  // connected node of five.
  for (let x = 0; x < columns; x++) {
    for (const y of TIE_TOP) pads.push([x, y])
    for (const y of TIE_BOTTOM) pads.push([x, y])
    groups.push(TIE_TOP.map((y) => [x, y]))
    groups.push(TIE_BOTTOM.map((y) => [x, y]))
  }

  // Power buses: each rail row is a run of five-hole groups, centred on the
  // board — n = the most groups that fit (6n - 1 columns used), and the
  // leftover columns split evenly between the two ends.
  const nGroups = Math.floor((columns + 1) / (BUS_GROUP + BUS_GAP))
  const used = nGroups * (BUS_GROUP + BUS_GAP) - BUS_GAP
  const busOffset = Math.floor((columns - used) / 2)
  for (const bus of BUS_ROWS) {
    for (let g = 0; g < nGroups; g++) {
      const x0 = busOffset + g * (BUS_GROUP + BUS_GAP)
      const group = []
      for (let i = 0; i < BUS_GROUP; i++) {
        const x = x0 + i
        pads.push([x, bus.y])
        group.push([x, bus.y])
      }
      groups.push(group)
    }
  }

  return { id, label, kind: 'breadboard', pitch: 0.1, width: columns, height: HEIGHT, pads, groups, channel: CHANNEL, busRows: BUS_ROWS }
}

const TEMPLATES = [
  buildTemplate('breadboard-full', 'Breadboard, full-size (63 columns)', 63),
  buildTemplate('breadboard-half', 'Breadboard, half-size (31 columns)', 31),
]

mkdirSync(OUT_DIR, { recursive: true })
for (const t of TEMPLATES) {
  const file = join(OUT_DIR, `${t.id}.json`)
  writeFileSync(file, JSON.stringify(t))
  console.log(`${t.id}: ${t.width}x${t.height}, ${t.pads.length} holes, ${t.groups.length} connection groups`)
}