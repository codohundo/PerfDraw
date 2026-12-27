# PerfDraw — Design Document

## Guiding Rules

These rules take precedence over everything else in this document — if a story or note conflicts
with a rule, the rule wins.

1. **Keep design and code simple and modular.** Prefer small, self-contained pieces with clear
   responsibilities over clever or tightly coupled ones.
2. **Use as few libraries as practical**, and avoid any library that chains in a large tree of
   other dependencies. Fewer dependencies means less to audit, update, and break.
3. **There will only be manual testing.** No automated test suites; features are verified by using
   the app. This is another reason to keep the design simple.

## Story Tracking

Every story heading ends with a status tag — `(implemented)` or `(not implemented)` — and that tag
is the single source of truth for what is done; counting the tags answers "how far along are we"
in one grep. A story that gets implemented flips its tag in the same change as the code, so the
doc never claims more (or less) than the code delivers.

Implemented stories additionally carry a plain `Implemented:` paragraph at the end of their block.
The tag says *whether*; the paragraph says *how* — what was built, and any deviation from the
story text worth recording. Not-implemented stories have neither, and gain both when their turn
comes.

## Tech Stack

- **Language:** TypeScript throughout.
- **UI framework:** Vue (as described above).
- **State management:** Pinia — official Vue state management, small and dependency-light, so it
  fits Guiding Rule 2; keeps the document model, library, and selection state clean and modular.
- **Dependencies:** kept to a practical minimum per Guiding Rule 2 — no heavyweight UI kits,
  utility frameworks, or component libraries unless a feature genuinely requires one.
- **Persistence:** browser localStorage plus JSON file download/upload (see Technical Notes).
- **Tooling:** Vite (with the Vue + TypeScript plugin) as the build tool and dev server. The dev
  server auto-reloads on changes (fast feedback for manual testing); the production build is plain
  static files with relative base paths, so it can be opened or served from anywhere with no
  server-side processing.

## High-Level Description

PerfDraw is a web-based single-page application (SPA) for laying out perfboards
(universal/perforated circuit boards). It is written in Vue and provides a simple tab-based MDI
(Multiple Document Interface) workspace where each tab is a perfboard design. It runs in the
browser with no backend required for the first version.

The core view shows both sides of the perfboard simultaneously — the top side on the left and the
bottom side on the right — so the designer can see and work on both sides at once. Components can
be placed on either side; because perfboard pins pass through the board, placing a component on one
side automatically shows its mirrored pin pattern (package footprint) on the other side.

Designs are built from a component library: components are stored in JSON library files (a file
may hold several components), each component with sections defining how to draw it (border,
label, pin layout), metadata such as a name, description, and nested category, and a randomly
generated GUID that uniquely identifies it (names may repeat; the GUID is the identity). Library
files can be exported as a JSON download and imported back with merge rules based on the GUID;
deleted components are tombstoned in the export and hidden from toolbars wherever the library is
imported. A top toolbar shows one dropdown menu per component
category — the menus and submenus are generated dynamically from the library contents, so they
always match the available components. A built-in component editor lets the user create new
components or edit existing ones on a 0.1" grid (pin and outline tools plus a properties form);
saved changes update the in-memory library, which can be exported as a JSON download. Wires connect pins and perf
points on either side (but a wire may only be drawn on one side at a time), routed either
point-to-point or in Manhattan style, with selectable color and size. All spacing uses the
standard 0.1" perfboard grid for the first version.

The board defaults to 27 pads tall by 36 pads wide and automatically expands when a component is
placed partially or completely off the edge. The view can be zoomed in and out with the mouse
wheel. A toolbar on the left edge holds the tools at the top (select, wire, nets, settings) with
the active tool's settings or lists below. Items can be selected and highlighted with the mouse
(hover, shift-hover for whole nets, click to pin a highlight, Ctrl+click to add to the selection), and
Delete removes everything selected. Undo/redo covers any change made in the current session;
making an edit clears the redo buffer.

The application tracks nets (groups of points connected by wires), lists them in the toolbar's
net list where they can be named, and exports the net list as a plain text list of nets. Layouts are saved
and loaded as JSON documents, and both layouts and the library are auto-persisted in the
browser's localStorage.

---

## Stories

### Epic 1 — Application Shell & Layout

**Story 1.1 — Tab-based MDI workspace** (implemented)
As a user, I want the application to open with a tab-based MDI layout so that I can have multiple
perfboard designs open at once and switch between them with tabs.

**Story 1.2 — Vue web SPA** (implemented)
As a developer/user, I want the application built as a Vue single-page app so that it runs in
the browser and can be served statically without a backend or installation.

**Story 1.3 — Configurable keyboard shortcuts** (implemented)
As a user, I want the main mode and action shortcuts configurable in settings, so that I can
switch tools and act without reaching for the toolbar. Defaults: **S** — Select mode; **W** —
Wire mode; **D** — delete the selection; **R** — rotate/flip (see below). Hitting the Select or
Wire key cancels whatever is in flight — component placement, a wire being drawn, a component
move — and switches to that mode, exactly like clicking the toolbar button. The **D** key deletes
in the same situations where Delete/Backspace do (Story 8.5), as an additional key. **R** is an
in-action modifier rather than a mode: while placing a component it also rotates the pending
component; while wiring in Manhattan mode it flips the remaining path. All four keys are
configurable in the settings section (Story 9.4, alongside "Shift to highlight"); the shortcut
guards keep working — typing these letters in a text field (net-name box, size inputs) never
triggers an action.

Implemented: the shortcuts live in the ui store (persisted with the other app settings in
localStorage) and the board workspace's window key handler acts on them: S/W cancel anything in
flight — pending component (ghost cleared), half-drawn wire chain, in-flight component move
(put back where it started) — then switch tool exactly like the toolbar buttons; D deletes the
pinned selection like Delete/Backspace; R rotates the pending ghost a quarter-turn while
placing, or flips the Manhattan bend order ('hv' ↔ 'vh') while a wire is being drawn — the same
acts as Shift+wheel. A Shortcuts group in the settings section (one label + single-key input per
action) rebinds them; invalid picks (empty or more than one character) are ignored and the input
snaps back. The handler is keydown-only and inert while a text field is focused or Ctrl/Cmd/Alt
is held, so browser chords (Ctrl+S, Ctrl+W) and typing stay untouched.

**Story 1.4 — Shortcut hints bar** (implemented)
As a user, I want a persistent bar listing all the keyboard and wheel shortcuts, so that I can
learn and remember them without digging through settings. Implemented: a slim hints bar runs
along the bottom of the working area, to the right of the toolbar (under both board panes),
listing every shortcut as a key chip with its action — the configurable keys (Story 1.3: Select,
Wire, Delete, rotate/flip), the fixed wire-tool keys (Story 6.7: 1–4 sizes, Ctrl+wheel colour),
and the long-standing ones (Shift+wheel rotate/bend, wheel zoom, Escape, Shift+hover highlight
scope). The configurable entries read the live settings, so rebinding a key updates the bar
immediately.

**Story 1.5 — Renaming a design tab** (implemented)
As a user, I want to click a design tab's name and type a new one, so that my designs can carry
real names ("Amp build v2") instead of the generic "Design N" they open with.

Implemented: clicking a tab's title swaps it for an inline editor (the same pattern as the
component list's instance-name editor, Story 9.5): the tab activates, the full name is selected,
and typing replaces it. Enter or a click away commits the new title — an empty name reverts to
the old one, since a tab needs something to read — Escape cancels, and the rename auto-persists
with the rest of the workspace (Story 2.3). The ✕ close button is untouched, and the board's
shortcut guard keeps the rename field inert for S/W/D/R and the Ctrl chords.

### Epic 2 — Document Model & Persistence

**Story 2.1 — Save and load layouts as JSON** (implemented)
As a user, I want to save my layout as a JSON document (download from the browser) and open it
again by loading a JSON file, so that my work persists between sessions and can be shared or
versioned.

Implemented: **File → Export layout…** downloads one design per file — the active tab only, so a
saved file is that design on its own and the other open tabs stay untouched; the file is named
after the design (e.g. `Amp-build-layout.json`, spaces and punctuation folded to dashes), and the
item is disabled while no design is open. **File → Import layout…** adds the file's designs as new
tabs and lands on the first one — open designs are never replaced, so there is nothing to confirm,
and a multi-design file imports every tab it carries. The format is unchanged — a
`perfdraw-layout` JSON document with a `designs` array — so exported files import back cleanly.
Auto-persist (Story 2.3) keeps saving all open designs to localStorage, unaffected; the
replace-the-whole-workspace load path survives only for that restore.

**Story 2.3 — Auto-persist with localStorage** (implemented)
As a user, I want the application to persist the current layout(s) and the in-memory library in
the browser's localStorage, so that I don't lose work if I close the tab or refresh, without
needing a backend.

**Story 2.2 — Undo / redo** (implemented)
As a user, I want to undo and redo any changes made in the current session, so that I can recover
from mistakes. The undo/redo history covers all editing actions; making any new edit after an
undo clears the redo buffer. History is session-only (not persisted with the layout).

Implemented: **Ctrl+Z** undoes and **Ctrl+Shift+Z / Ctrl+Y** redoes (also on Cmd for Mac
keyboards), while a text field is focused the keys stay the browser's — native text undo in the
net-name box. History is snapshot-based and session-only: every edit records a full JSON copy of
the design's content (board, wires, net names) just before the mutation, kept per design in a
history store; undo swaps in the previous snapshot and pushes the current state onto the redo
buffer, and any new edit clears redo. Covered edits: placing a component (a refused click records
nothing), each committed wire segment, tapping into a wire (solder/split/unsolder), deleting a
wire/net/component, moving a component, re-routing a wire endpoint or bend, renaming a net, and
changing the board size — each as one entry. Drags record their snapshot lazily at the first real
move (past the click/no-move threshold), so a press that only pins records nothing and an
Escape-cancelled drag has its entry discarded. Closing a design tab or loading a layout file
forgets history that no longer matches the screen. The store is deliberately a small
`record()`/`undo()`/`redo()` seam so the git-like version-history backend (Future Ideas) can
replace storage without touching a call site.

### Epic 3 — Board Display

**Story 3.1 — Dual-side board view** (implemented)
As a user, I want both sides of the perfboard displayed at the same time — top side on the left,
bottom side on the right — so that I can see and work on both sides simultaneously.

**Story 3.2 — 0.1" perfboard grid** (implemented)
As a user, I want the board rendered with 0.1" hole spacing so that placements and wires align to
the physical perfboard grid.

**Story 3.3 — Default board size with auto-expansion** (implemented)
As a user, I want the board to default to 27 pads tall by 36 pads wide and to grow automatically
in any direction when a component's pins would otherwise hang off an edge, so that I can grow the
board as my design grows without having to resize it manually. Only pin positions trigger growth —
the component's body outline is allowed to overhang the board edge, and a placed component is never
shifted away from where I clicked it.

**Story 3.4 — Mouse-wheel zoom** (implemented)
As a user, I want to zoom the view in and out with the mouse wheel, so that I can work on fine
detail or see the whole board.

Implemented: the zoom anchors at the cursor — the point under the mouse stays put while the
view scales. The anchor is computed through the SVG's own screen transform (the same pattern
pad-snapping uses), so it stays exact whatever letterboxing, pane labels or stale pane sizes
do to the layout — including the single-side view, where the old manual pixel math anchored
from the wrong point (the pane's aspect ratio differs from the side-by-side layout). On the
mirrored bottom pane the anchor is computed in the pane's mirrored view space, so the point
under the cursor holds there too.

**Story 3.5 — Synchronized panning (right-drag)** (implemented)
As a user, I want to pan by holding the right mouse button and dragging, so that I can move around
the board. Both board views pan together such that I am always looking at the same part of the
board: dragging on the top view moves the bottom view in the opposite direction (mirrored), keeping
the two views aligned.

Note (updated with the whole-set mirror): the *invariant* holds — both panes always show the
same physical region and pan together. The bottom pane reflects the **whole design** — every
board, pad, wire end and label — through **one mirror axis** (the design's `axisX`, set to the
boards' union middle when the design's view is first created and sticky for its lifetime), and
its **view window** reflects through the same axis. Panning one pane therefore drags the other
the opposite way on screen — drag the top left and the bottom goes right. The axis cancels out
of what is visible (content and window share it) but must be consistent across every pane job
and stable mid-gesture: a live axis would make a dragged board freeze on screen when it drags
past the union's edge. Vertical panning is not mirrored — the axis is vertical.

**Story 3.6 — Board and pad colours** (implemented)
As a user, I want the board and pad colours specified so that the workspace reads consistently and
any change is a deliberate, recorded decision. Canonical defaults (as implemented in Epics 3/5):
board body dark green `#23402f` with a faint light outline; each pad a dark hole `#101410` with a
copper ring `#b87333`; placed-component pins gold dots `#f2d374` with white pin numbers on both
sides; component body outlines light blue `rgba(170, 195, 255, 0.85)` with a faint fill. See-through
footprints on the opposite side keep the pin colour and fade the outline and label (Story 5.2).
Any future change to these colours must be recorded here.

Implemented: audited against the rendering — every canonical value already matched the code
exactly, so this story is the recorded decision itself, now with the supporting values pinned
too. The full canonical set (all in `BoardSide.vue`): board body fill `#23402f`, body outline
`rgba(255, 255, 255, 0.18)` at 0.15 pad stroke; pad hole `#101410`, copper ring `#b87333` at 0.12
pad stroke; pin dot `#f2d374` with a 0.06 black edge (`rgba(0, 0, 0, 0.5)`); pin numbers
`rgba(255, 255, 255, 0.85)` on both sides; component outline stroke `rgba(170, 195, 255, 0.85)`
with fill `rgba(140, 170, 255, 0.1)`, label `rgba(255, 255, 255, 0.8)`; see-through footprints
(and the opposite side's wires) fade to 0.35 opacity while pins and pin numbers stay full-colour.
These literals are the source of truth: a future change edits this note in the same change.

### Epic 4 — Component Library

**Story 4.1 — JSON component library** (implemented)
As a user, I want a single library folder in which every JSON file is pulled in, each file
specifying components with how to draw them (border, label, pin layout) along with a name, a
description, a nested category, and a randomly generated GUID that uniquely identifies the
component. Duplicate names are allowed (GUIDs are the identity); the description and category help
the user tell similar parts apart. A single library file may contain multiple components, so that
the component set is extensible without changing the application.
Every pin carries a number: a positive integer, unique within the component. Numbers need not start
at 1 or be contiguous. A component whose pin numbers violate this (missing, non-integer, negative,
or duplicated) is rejected when the library loads, with a console warning, so bad data never
reaches the board. Pin numbers are drawn next to each pin on both sides of the board. The bundled
sample library includes a single-pin "Pin" part (no body outline), so a soldered junction pin can
be placed manually — the same node connection pins create when wires land on a pad (Story 6.5).
Components may carry an optional `refPrefix` override for their reference-designator prefix
(Story 5.4); the sample "Pin" part sets `"refPrefix": "TP"`.
The part's `name` is the **part name** and is mandatory: a component with a missing or blank
name is rejected wherever a library loads (bundled files, imported files, stored overrides),
never reaching the board. Components may also carry a `partNumber` (manufacturer/ordering
number, e.g. "SN74HC00N") and a `partSource` (where the part comes from, e.g. "Digi-Key");
both are free text, optional, and travel with the part through exports and imports.

**Story 4.2 — Top menu bar generated from the library** (implemented)
As a user, I want a top toolbar with a dropdown menu for each component category, and the menus
and submenus generated dynamically from the set of components in the library, so that the menus
always reflect what is actually available and new categories appear without any code changes.
Picking a component from a menu starts placement of that component. When I hover over a component
in the menu, a tooltip shows its description and category, so similarly named parts can be told
apart before picking.

**Story 4.3 — Export library** (implemented)
As a user, I want to export the component library as a JSON download, so that I can back it up,
share it, or move it between machines. Deleted components (see Story 4.5) are included in the
export marked as deleted.

Implemented: File → "Export library…" downloads `perfdraw-library.json` — the whole library as a
single library document, every component included with its tombstone flag (`deleted: true` for
deleted parts), so a deletion survives export/import cycles and hides the part on other
machines' toolbars. The file is the same format import accepts (Story 4.4), pretty-printed.

**Story 4.4 — Import library (merge)** (implemented)
As a user, I want to import a library JSON file and merge it into the current library with the
following rules, so that imports are safe and predictable:
- identical parts (same GUID, same definition) are skipped;
- parts with the same GUID but a different definition are overwritten by the imported file;
- new parts (unknown GUIDs) are added;
- deleted vs. active status is resolved latest-wins: a part marked deleted in the imported file
  is marked deleted locally (hidden from the toolbar), and a later import containing the same
  GUID as active brings it back — so the most recently imported state always wins, and deletions
  and resurrections propagate between library copies.

Implemented: File → "Import library…" picks a JSON file, validates every component under the
Story 4.1 rules (bad pin numbers etc. are rejected with a console warning and counted, never
reaching the board), and merges per the rules above — identity is the normalized definition, so
"identical" means byte-equal after normalization. Every imported component is recorded as a
per-GUID override in localStorage (`perfdraw:library-overrides`) and re-applied over the bundled
files on every load, which is what makes latest-wins real: an imported deletion hides the part
from the menus and survives reloads, and a later import carrying the same GUID active brings it
back. A malformed file is refused with a message and changes nothing (the merge builds the next
list in one pass and writes storage once at the end); a summary alert reports added / updated /
already-identical / invalid counts.
Components missing the mandatory part name (Story 4.1) are rejected as their own category: the
alert's counts subtract them from the generic invalid count and a **"Rejected — missing part
name"** section follows, listing every refused component by GUID so the file can be fixed.

**Story 4.5 — Delete a component from the library** (implemented)
As a user, I want to delete a component from the library, so that I can clean up parts I no
longer want. Deletion removes it from the top menu bar but keeps a "deleted" marker (tombstone)
in the library model; the exported file records the component as deleted so the deletion survives
export/import cycles and hides the part on other machines' toolbars. Tombstoned components are
never purged — tombstones are simply left in place (the core library may be refreshed with
release updates from time to time).

Implemented: File → "Manage library…" opens a dialog listing every part (name, category path,
pin count) with a Delete button on each active one — tombstones are listed too, dimmed with a
"deleted" tag, never purged. Deleting asks for confirmation, flips the part's tombstone flag,
and records it as a library override (Story 4.4's persistence), so the deletion survives reloads,
appears in exports, and hides the part from the menus everywhere. Re-importing the part active
brings it back (latest-wins). The dialog's hint text says all of this.

**Story 4.6 — Deleted components in existing layouts** (implemented)
As a user, I want that when a layout uses a component that has been deleted from the library, the
placed instances are labeled as deleted and I can keep working with them (select, move, wire), but
I cannot place new instances of that component, so that old designs stay usable while the library
moves on.

Implemented: the board already looked instances up in the full library (tombstones included), so
placed parts of a deleted component keep drawing, selecting, moving and wiring exactly as before —
nothing about the tombstone flag changes geometry. The component list labels them: the row dims
and carries a red "deleted" marker (with a tooltip), while hover, pin and multi-select keep
working. New placements stop at the source: the part menus are generated from the visible (active)
components only, and the placement ghost resolves through the pending-component getter, which
excludes tombstones — a deleted part can no longer be picked, and an instance already pending when
the deletion happens simply cannot be placed. Wiring-tool pins are unaffected: the list's TP
exclusion checks the part by name, so even a tombstoned "Pin" part keeps its TPs out of the
component list.

### Epic 5 — Component Placement

**Story 5.1 — Place components on either side** (implemented)
As a user, I want to place a component on either the top or bottom side of the board, so that I
can build realistic two-sided layouts.

**Story 5.2 — Automatic mirror/package view on the opposite side** (implemented)
As a user, I want the pin layout (package footprint) automatically shown on the opposite side when
I place a component, so that I can see how the component's pins appear through the board.
The see-through pins (and their numbers) are drawn in the same colour as the solid pins so they
read as coming through the board; the body outline and the component label stay faded on the
see-through side.

**Story 5.3 — Drag-and-place with snapping and rotation** (implemented)
As a user, I want a selected component to pop onto the mouse cursor so I can drag it around the
board, snapping to the 0.1" grid/pins and rotating it with Shift + the mouse wheel, and place it
with a click, so that placement is fast and accurate. The wheel without Shift always zooms the
view (Story 3.4), even while a component is on the cursor.
A component is placed with its lowest-numbered pin on the pad under the cursor (the ghost follows
the same rule), so clicking a pad puts that pin exactly there regardless of rotation. The snap
target is centred on the middle of each pad: a pad captures the cursor only while the cursor is
within half a pad pitch of its centre, in both axes. Placement is sticky: after a click the
component stays on the cursor (keeping its rotation) so copies can be placed in a row, until
another component is picked or Escape is pressed — Escape returns to wire-drawing mode.

One hole, one lead: a pad that already carries a pin is occupied, so a placement that would put
any pin of the component on an occupied pad is refused — the click does nothing at all, the part
stays on the cursor, and the mode is unchanged, as if the click never happened. Occupancy is
physical: it counts pins from every placed component on either side, whether the pin came from a
manual placement, the wiring tool (Story 6.5), or another component's footprint. A pad carrying
only a wire (or an unsoldered via tip) is not occupied — a pin placed there solders to the wire
(Story 7.1) instead of overlapping anything.

**Story 5.4 — Reference designators** (implemented)
As a user, I want every placed component instance to carry a short reference designator (U0, R1,
C2, …) so I can tell instances of the same part apart on the board and in the net list.

Implemented: each placed instance gets a `ref` assigned at placement — the next free number for
the part's prefix, starting at 0 (first IC is U0, then U1, …). The prefix comes from, in order:
an explicit `refPrefix` override in the component library entry; a keyword in the component's
name (the usual schematic symbol letters — U ICs, R resistors, C capacitors, L inductors, D
diodes, Q transistors, Y crystals, SW switches, J connectors, K relays, T transformers, F fuses,
RV pots, BZ buzzers, BT batteries, TP test points); a keyword in any category path segment; or
"X" as a last resort. The board label shows the instance ref (falling back to the library name
for instances saved before designators existed). Refs persist with the design.

**Story 5.5 — Instance names** (implemented)
As a user, I want every placed component instance to carry its own name — distinct from the
library part's name — so I can give each placement on a design a meaningful label of its own.

Implemented: each placed instance carries a `name` field in the design copy (never the library
copy). At placement it is populated with the part's name, so a fresh DIP-14 reads "DIP-14" until
renamed; wiring-tool pins carry the "Pin" part's name like any other. The component list shows
the instance name, and clicking a row's name opens an inline editor: every keystroke is saved
straight onto the placed instance (no Save button — the design's auto-persist carries it),
Enter or a click away finishes, and Escape restores the name it had when editing started. Names
persist with the design; instances saved before names existed show the library part name (the
empty stored name falls back to it everywhere).

### Epic 6 — Wiring

**Story 6.1 — Wire between perf points and pins** (implemented)
As a user, I want to create wires by clicking from one perf point or pin to another, so that I can
make electrical connections between components. A left click starts a wire at the pad under the
cursor (pins sit on pad coordinates, so clicking a pin wires its pad); a dashed rubber band follows
the cursor snapped to pad centres, and a second click commits the segment. Placement chains: each
committed segment immediately starts the next wire from that point, so a run of clicks draws a
connected polyline. Clicking the segment's own start point cancels that segment; Escape cancels
the current (uncommitted) segment only — segments already drawn stay. New wires use the colour,
size, and routing picked in the left toolbar's wire tool settings (Stories 6.2/6.3, 9.1).

Implemented (Epic 8 addition): in wire mode, clicking an existing wire taps into it — the click
solders the closest point on the wire's path and the new chain starts from it. A mid-span tap
splits the wire at the clicked pad: a connection pin (Story 6.5) lands exactly where the user
clicked and both halves share it as a soldered joint, so the tap joins the wire's net instead of
starting a parallel one. An endpoint tap solders that end (a via tip becomes a connection); a tap
on a Manhattan bend splits the wire so the bend becomes the joint. Wires carry an invisible hit
strip several times wider than the visible stroke, so a near-miss click still counts as a wire tap
(hover, pin, tap-in) rather than falling through to the board and starting an unrelated wire.

**Story 6.2 — Point-to-point and Manhattan routing** (implemented)
As a user, I want to choose between point-to-point (straight) and Manhattan (orthogonal) routing
for wires, so that I can draw wires that suit the layout style. Routing is a per-wire property
chosen in the left toolbar's wire tool settings (Story 9.1); Manhattan wires are drawn as edges
only (stroke, no fill), and the rubber-band preview shows the routing the new wire will take.
While drawing a
Manhattan wire, Shift + mouse wheel toggles which leg comes first — horizontal-then-vertical
(the default) or vertical-then-horizontal — and each drawn wire stores the bend it was drawn with.
Wires saved before routing existed load as straight; wires saved before the bend existed load as
horizontal-first.

**Story 6.3 — Wire color and size** (implemented)
As a user, I want to pick the wire color from a palette of 12–16 high-contrast colors (the
rainbow hues plus black and white) and the wire size (tiny, small, medium, large), so that I can
visually distinguish different signals (power, ground, etc.) at a glance.

Suggested 16-color palette: black, white, red, orange, yellow, lime, green, teal, cyan, blue,
navy, purple, magenta, pink, brown, gray.
The palette and the four sizes are pickable in the left toolbar's wire tool settings (Story
9.1); the picks are tool preferences (persisted across sessions and designs) applied to newly
drawn wires. Per-wire overrides arrive with selection in Epic 8.

**Story 6.4 — One side per wire** (implemented)
As a user, I want each wire confined to a single side of the board, so that the drawing reflects
that real wires run on one side only. The wire's side is the pane where the first click happened;
the second click may land on either pane (both show the same physical board). On the opposite pane
a wire draws as a faded see-through line, consistent with component see-through footprints
(Story 5.2).

**Story 6.5 — Connection pin on wire endpoints** (implemented)
As a user, I want a left-clicked wire endpoint to put a single pin on the pad it lands on, so that
I can see at a glance which pads a wire is actually connected to.

Implemented: every soldered wire end that lands on a bare pad gets a pin — an instance of the
sample library's single-pin "Pin" part (Story 4.1) placed as a real component with the next free
TP reference, exactly as if it had been placed by hand; a pad that already carries a pin is left
alone. A via end (a free corner, Story 6.6) is not soldered and gets no pin — a later tap that
solders the tip adds one then. The pin is drawn in the normal pin colour, on BOTH panes at full
colour (the connection is physical, even though the wire itself is one-sided — like component pins
showing through the board). Because connection pins are placed components, they survive reload and
file round-trips for free. A pad carrying a connection pin is a net junction where wires on the top
and the bottom can join and continue on either side.

**Story 6.6 — Free corners (route around a pad without connecting)** (implemented)
As a user, I want to right-click while drawing to put a corner into the wire WITHOUT it touching
the pad, so that I can route a wire around obstacles without implying that it is soldered to pads
it need not touch. A right-clicked endpoint is stored as a "via": the wire runs to that pad
coordinate, the next segment continues from it (chaining, Story 6.1), and the pad is left
completely untouched visually — no highlight, no marker; it is just a corner in the wire.
Right-drag pan is unaffected: a right press that travels is a pan, one that stays put is a
right-click. Wires saved before vias existed load with every endpoint connected.

**Story 6.7 — Wire size and colour shortcuts** (implemented)
As a user, I want fixed keyboard and wheel shortcuts for the wire tool's size and colour, so that
I can change them without moving the mouse to the toolbar. While in wire mode, keys **1/2/3/4**
select the wire size tiny/small/medium/large, exactly like the size buttons. **Ctrl+wheel** over
either board pane steps through the palette in order — wheel up advances (red → orange), wheel
down retreats (red → white), wrapping at both ends — and changes the wire tool's colour for
newly drawn wires. The browser's own Ctrl+wheel page zoom is suppressed over the panes. These
keys are fixed (not configurable, unlike Story 1.3); the shortcut hints bar (Story 1.4) lists
them.

### Epic 7 — Nets

**Story 7.1 — Net tracking** (implemented)
As a user, I want the application to automatically track nets (sets of points connected by wires),
so that I can see what is electrically connected.

Net tracking must distinguish wire nodes from junctions, and the data model already carries the
difference: a via corner (Story 6.6) is just a bend in a wire's path — NOT soldered, NOT a
junction; it must never join nets. A connection pin (Story 6.5) IS a real soldered pin, so a pad
carrying one is a junction node: wires on the top and the bottom can join through it and continue
on either side. (Manually placed single-pin parts, Story 4.1 sample, are the same kind of node.)

Implemented as a hover highlight: hovering any wire, connection pin, or component pin lights up
its whole net ON BOTH SIDES of the board (the hovered net is shared state, mirrored into both
panes) — the net's wires get a bright underlay, its pads and pins get white rings, and a via tip
shows a dashed ring (part of the wire's path, not soldered). Nets are computed from the
wires and placed pins with a union-find over pad junction clusters; via ends of chained segments
share a per-pad pass-through node, so a run of right-clicked corners stays one continuous wire. A
via tip joins the pad's soldered joint only when the pad carries a soldered pin — the pin solders
the wire tip at its pad — while a bare via tip passes through without ever merging into the joint.

The same soldering rule runs along the wire's whole path: a wire is copper lying on the board, so
every pad along its drawn path that carries a pin is soldered to the wire there. A pin placed on a
wire mid-span joins that wire's net, and two wires crossing at a pin-carrying pad share the net
through it — while wires that merely cross at a bare pad stay separate nets.

**Story 7.2 — Net naming and export** (implemented)
As a user, I want to name nets and export the net list as a plain text list of nets (one net per
line, with its connected points), so that I can document the design and hand it off.

Implemented: File → "Export net list…" downloads the active design as `<title>-netlist.txt`, one
net per line as `Name: point point …`. A point is the pin's label (`U0-1`) when the net touches
that pad through a component pin, and `(x, y)` for a plain soldered pad; via tips are never
listed. A net's identity — the key its custom name is stored under — is the sorted set of
its soldered pads, so names follow the copper: edit the pads and the name resets to automatic.
Names persist with the design (layout file + localStorage).

**Story 7.3 — Net list panel** (implemented)
As a user, I want a side panel listing all nets, where each net's name is shown and can be
edited, so that I can review and name the connections without hunting around the board.

Implemented: the net list sits at the bottom of the left toolbar — always visible, taking about a
third of the toolbar's height and scrolling when the list is longer — listing every net of the
active design with an editable name (blank falls back to the automatic name, Story 7.4). Each
net's copper shows as pairs of soldered points — `(TP5-1,TP6-1),(TP6-1,U0-3)` — a pad carrying a
pin by its pin label, a bare soldered joint as a red X. A wire soldered to a pin mid-span splits
into two pairs at that pin, and wires chained through a bare via corner merge into one run: the
corner is routing, not a junction, so the list shows electrical junctions only. A wire that ends
at a bare via — soldered to nothing (e.g. an unfinished chain abandoned with Escape) — shows the
pin it starts from and a red X at its free end. The list and the
export share one net computation (`useDesignNets`), so they can never disagree; the text export
(Story 7.2) keeps the flat connection-point list. (The list used to be a right-hand panel beside
the board, then a toolbar section you opened with a button; it is now pinned to the toolbar
bottom.)

Highlighting is two-way: hovering a net row lights up that net on both board panes, and hovering
a wire, connection pin, or component pin on the board highlights its row in the list. The
shared state is the net's key in the ui store, so every view resolves the same net independently.

**Story 7.4 — Default net names from pins** (implemented)
As a user, I want nets created by component pins to be named automatically after those pins, so
that the net list is meaningful before I rename anything.

Implemented: a net defaults to `<ref>-<pinNumber>` of its first component pin — real component pins
take precedence over wire-derived connection pins (Story 6.5, which are placed Pin-part instances
too), sorted by reference designator, then pin number — e.g. U0-1. A net whose only pins are
wire-derived TPs is named after its first one (e.g. TP5-1); only a net with no pins at all falls
back to "Net N". A user-given name always wins, and the export uses the same names.

**Story 7.5 — Net list filter** (implemented)
As a user, I want a filter checkbox in the net list title area so that I can hide nets that are
not soldered to anything and focus on real connections. The net list's title row ("Nets",
Story 7.3) gains a right-justified control: the label "filter" with the checkbox to the right of
the label. When checked, any net with no soldered joints is hidden from the list — e.g. a wire
chain abandoned at a bare via (the red-X free ends from Story 7.3); every other net is soldered
at its listed pads or pins, so only degenerate wires drop out. When unchecked, all nets show.
This is display-only: the hidden nets stay in the design, still export (Story 7.2) and still
highlight from the board, and their custom names persist; hovering such a wire on the board
simply finds no visible row to light up.

Implemented: the "Nets" title row carries a right-justified "filter" label with the checkbox to
its right (session-only state, reset per page load). A joint is where two copper ends meet, so
the filter keeps a net only when it has at least two soldered points: its joint pads (`NetPad.via`
is true exactly when the net touches a pad only through unsoldered wire ends) and its pins,
maxed rather than summed because a pin sits on its pad — two wires crossing at one pin-carrying
pad are two points on one pad and stay. Isolated component pins (one-point nets, which the list
labels "No soldered junctions") and chains dangling off a bare via drop out; the filter reuses
the net computation and can never disagree with the list's red X's. The header count and the
empty-state message follow the visible rows ("No nets match the filter." when the filter hides
everything that exists). Export, board highlighting and net names are untouched.

---

### Epic 8 — Selection, Highlighting & Deletion

**Story 8.1 — Hover highlighting, configurable scope** (implemented)
As a user, I want that when I hover over a wire it highlights — the whole net or just the segment
under the cursor, my choice — so that I can instantly see what is under my cursor and where it
connects. The highlight reverts when I move the mouse away.

Implemented: the "Shift to highlight" checkbox in the toolbar's settings section (Story 9.1 —
this preference used to live in a PerfDraw menu, which is gone) flips what a plain hover shows.
Unchecked (the default) a plain hover highlights the whole net; checked it highlights just the
wire segment under the cursor (the wire plus its two endpoint pads). Hovering a pad or pin always
shows the whole net — a pad has no single segment. The highlight appears on both panes at once
and syncs with the net list (Story 7.3).

**Story 8.2 — Shift flips the hover scope** (implemented)
As a user, I want that holding Shift while hovering flips between highlighting the whole net and
highlighting just the segment under the cursor — either way round — so that I can trace
connections across the board without changing the setting.

Implemented: while Shift is held the hover scope inverts (net → segment, or segment → net). Shift
is tracked live, so pressing or releasing it mid-hover flips the highlight immediately, and losing
window focus while Shift is down drops the held state.

**Story 8.3 — Wire/select modes; click to pin a highlight** (implemented)
As a user, I want a mode switch between drawing and selecting: clicking a wire, net, or component
should keep it highlighted even after I move the mouse away, and clicking something else should
return the previous item to normal and highlight the new one, so that I can keep track of what I
am working on.

Implemented: the left toolbar's Select and Wire tool buttons (Story 9.1) switch between wire
mode and select mode (the active tool stays lit), and Escape, when it has nothing else to
cancel, also returns to select mode. Switching to select mode ends a half-drawn chain;
switching to wire mode clears the pin, so a stale highlight never lingers over the drawing
(the wire tool has no pinned-selection concept). In select mode, clicking a wire pins its
whole net highlighted (the net list row stays highlighted too), and clicking a component
pins rings on its pins; clicking the same item again unpins it, clicking another item swaps
the pin, and clicking empty board or a pad clears it. In wire mode, clicks behave as before
(Story 6.1, including tap-in).

**Story 8.4 — Multi-select with Ctrl** (implemented)
As a user, I want holding Ctrl while clicking to add more wires, nets, or components to the
selection, so that I can work with several items at once.

Implemented: the pinned selection is a list. Ctrl/Cmd-click on a wire (either the wire itself or
its grab node), a component, or a net list row toggles that item in or out of the selection,
keeping the rest; a plain click still swaps to the single clicked item or clears when it is
already pinned. Every selected item stays highlighted — all pinned components ring their pins
(both panes), and the first net-shaped entry (a net row pin, or a pinned wire's net) keeps the
whole-net highlight while the others ring their own items. Delete/Backspace/D removes the whole
selection in one go — wires take their wiring pins, nets take their wires and names, components
take their soldered wires — recorded as a single undo entry, so one Ctrl+Z restores the batch.
The toolbar's wire properties (Story 8.8) show the first pinned wire when the selection holds
one. Ctrl+click is listed in the hints bar (Story 1.4).

**Story 8.5 — Delete the selection** (implemented)
As a user, I want pressing Delete to remove all currently selected wires, nets, and components, so
that I can clean up the board quickly. (This action is undoable — see Story 2.2.)

Implemented: Delete — or Backspace, since laptop keyboards often lack Delete — removes the
pinned selection, in either board mode. A pinned wire goes, and so do
the wiring pins the tool added at its soldered ends — a "Pin" instance is removed with the wire unless
a remaining wire still ends on that pad (a via tip over a pin-carrying pad joins the pad's cluster, so
it counts as still using the pin); real component pins are never touched. Nets become selectable for
the first time: clicking a net list row pins/unpins that net (completing Story 8.3's "wire, net, or
component"), highlighting it on both panes; Delete on a pinned net removes every wire of the net and
drops its custom name. A pinned component is removed from the instance list, so it disappears from
both panes at once — its wires stay for now (Story 8.6 removes them). Delete pressed inside a text
field (a net name) edits text instead of deleting. Undo is not available yet: the history stack is
Story 2.2, still to come, and deletes will flow through it then.

Testing follow-up: the gold circle Story 6.5 draws at a soldered wire end now only appears on pads
that actually carry a component pin. Deleting a pin instance used to leave that circle behind — the
wire stays soldered to the pinless pad until Story 8.6 — a gold pin with no pin behind it. A pinless
soldered end is a bare joint: the net list shows the red X, and the board now shows no circle either.

**Story 8.6 — Deleting a component removes it from both sides** (implemented)
As a user, I want that deleting a component removes it from both sides of the board (its package
footprint on the opposite side goes too), and any wires connected to its pins are removed as well
— but the nets themselves are not deleted (the remaining parts of the net stay), unless the whole
net was selected for deletion.

Implemented: deleting a pinned component takes its soldered wiring with it. A wire goes when one
of its joint endpoints sits on a pad the component carries a pin on (rotation included); the
instance still leaves both panes at once, the bottom view mirroring the same component. Via tips
are not connections — a wire routed through a pin pad unsoldered stays — and a pin that only sat
mid-span under a wire does not delete it either: that soldering simply ends when the pin leaves.
Wiring pins the tool added at a removed wire's ends are cleaned up as in Story 8.5, and nets are
never deleted outright: the remaining wires keep their net, while a net that loses every wire
vanishes on its own, custom name included.

**Story 8.7 — Moving a placed component** (implemented)
As a user, I want to pick up a placed component and drop it at a new spot on the board, so that I
can fix a layout mistake without deleting and re-placing it. The move follows the Story 5.3 rules:
the component snaps to the 0.1" grid/pads, and a drop is refused — the component stays on the
cursor for another try — if any of its pins would land on a pad occupied by another component's
pin. A component never blocks itself: its own pins' current pads count as free, so sliding a DIP-14
down one row is a legal move. Escape cancels the move and the component returns to where it
started.

Wires stretch to follow: for each affected wire, the end soldered to one of the component's pins
(the chip end) relocates to that pin's new pad while the wire's other end stays put, and the wire
redraws as a single straight segment from the new pin pad to that existing other end. Wires soldered
to pads the component merely sat on — bare joints and wiring-tool connection pins — stay where they
are, and a wire keeps its drawn path when a pin only sat mid-span under it (that soldering simply
ends when the pin leaves). Moving and re-routing the wires themselves is covered by Story 8.8.

Implemented: in select mode a press on a placed component picks it up: the component follows the
cursor snapped to pads, keeping its grip relative to the grab point, and a press that never
travels is still the click-to-pin of Story 8.3. A drop is refused — the component stays on the
cursor for another try — when any of its pins would land on a pad carrying another component's
pin; the pads its own pins occupy count as free, so sliding a DIP along a row is legal. Escape
mid-move puts the component back where it started. A valid drop commits the origin and stretches
the wiring: every wire end soldered to one of the moved pins follows that pin to its new pad
while the other end stays put, redrawing as a single straight segment (bend order and any
explicit bend point dropped); bare joints, wiring-tool pins, via tips and mid-span passes keep
their drawn path. Nets follow automatically, since pins are physical and read from the placed
instances. Mid-move the component can be rotated a quarter-turn with the rotate key (Story 1.3,
default R) or Shift+wheel — it spins around the point being held, so that point stays under the
cursor; the rotation is part of the same undo entry, and Escape restores the original rotation
along with the original position. The drop legality check runs against the rotated pins.

**Story 8.8 — Editing wire geometry** (implemented)
As a user, I want to grab a drawn wire's corners and ends and drag them to new pads, and to change
a selected wire's routing, so that I can re-route copper without erasing and redrawing it.

In select mode, corners that carry no pin — via corners (Story 6.6), Manhattan bends and wire ends
that are not on a pin — show a small grab node, so they are easy to spot and grab. Dragging a node
snaps to pad centres like placement does and moves that point to the pad under the cursor: the wire
redraws from the new position using its own routing property, and the moved point keeps its kind —
a via stays an unsoldered corner, a joint solders to its new pad, a bend becomes a new bend. A click
without dragging keeps the pin-highlight behaviour (Story 8.3), and Escape cancels a drag in
progress, restoring the wire's original shape. Re-routing is undoable (see Story 2.2).

When exactly one wire is selected, the toolbar's list area shows that wire's properties — routing,
bend order, size and colour — and changing one edits the selected wire and redraws it immediately.
With nothing selected, Select's list area stays empty (Story 9.2).

Implemented: in select mode every corner that carries no pin draws a small grab node on both panes —
a via tip, a Manhattan bend, or a wire end whose pad has no component pin; a point on a pin-carrying
pad gets no node, the pin is the anchor there. Dragging a node snaps to pad centres like placement and
moves that point live: an end keeps its kind (a via stays unsoldered, a joint solders to its new pad)
and the wire redraws with its own routing; dragging a bend stores an explicit bend point — a two-point
L can only bend at two derived corners, so an arbitrary new pad needs a stored one. The wire carries
that point as an optional `mid` field (saved and validated like the rest); while it is set the wire
draws start → mid → end and its routing/bend-order properties sleep, and changing either property
drops the explicit point again so the L redraws. Nets treat the explicit bend like any other copper:
a pin under it joins the net (the mid-span solder rule), and net-list segments split there. A click
without dragging pins the wire (Story 8.3); Escape mid-drag restores the wire's original shape.
Re-routing is undoable once Story 2.2 lands — like every edit so far, it isn't yet.

The toolbar follows: with exactly one wire pinned in select mode, the list area shows its routing,
bend order (Manhattan wires only), size and colour, and changing one edits that wire and redraws it
immediately. With nothing — or a net or component — pinned, Select's list area stays empty (9.2).

**Story 8.9 — The other side doesn't capture the mouse** (implemented)
As a user, I want the see-through elements on the far side of the board — the faded wires and
package bodies — to ignore the mouse, so I can click the near-side copper showing through them. The
far side must keep looking exactly the same, and I must still be able to move far-side packages by
dragging their pins.

Implemented: in each pane the far side's wires — both the faded stroke and its invisible click
strip (Epic 8) — and the far side's package bodies, ref/part/pin labels are `pointer-events:
none`, so presses fall through to whatever is beneath: the near-side wire's hit strip, or the
board itself. Grab nodes (Story 8.8) are no longer drawn for the far side's wires, so they can't
sit on top of the near side and swallow presses either. Pins stay fully interactive on both sides
— pressing a see-through package's pin still drags that package (Story 8.7) — and the joint pins
of Story 6.5 are untouched. This is purely a hit-testing change: nothing about the rendering moves.

---

### Epic 9 — Toolbar

**Story 9.1 — Left toolbar layout** (implemented)
As a user, I want a toolbar on the left edge of the window with the tools at the top and the
settings for the active tool at the bottom, so that tool switching and configuration are always
within reach.

Implemented: the left toolbar is a vertical column on the left edge of the working area (left of
both board panes, full height from under the tab bar to the window bottom). At the top sit three
state buttons in a single full-width column — Select, Wire and Settings — which light exclusively:
picking one clears the others. Below the tools, a list area shows the active state's settings: the
wire tool's properties (routing, size, colour), or the settings section (board size, Story 9.4,
plus app preferences like "Shift to highlight", Story 8.1); Select has none. Settings bumps out of
wire mode, so board clicks while settings are open don't draw wires. The net list (Story 7.3)
sits at the bottom of the toolbar — always visible, taking about a third of the toolbar's height
and scrolling when needed. The former horizontal settings bar and its mode-toggle button are gone
— mode switching is the Select/Wire buttons (Story 8.3).

**Story 9.2 — Select tool** (implemented)
As a user, I want a select tool used for selecting and moving drawn items (it has no settings), so
that I can manipulate the board contents directly.

Implemented: the Select tool activates select mode (Story 8.3) — clicks pin the highlight of
wires, nets and components, and the tool has no settings. Moving drawn items is not implemented
yet; it arrives with the remaining Epic 8 work (multi-select, Story 8.4, and deletion, Stories
8.5/8.6).

**Story 9.3 — Wire tool** (implemented)
As a user, I want a wire tool for adding wires between pads and pins, whose settings let me pick
the wire color from the palette (Story 6.3) and the wire size (tiny, small, medium, large), so
that new wires are drawn with exactly the look I want.

Implemented: the Wire tool activates wire mode; its settings — routing style (straight /
Manhattan), size (tiny/small/medium/large) and the 16-colour palette — sit in the toolbar's list
area below the tools and apply to newly drawn wires (Stories 6.2/6.3). The picks persist across
sessions and designs, as before.

**Story 9.4 — Settings tool** (implemented)
As a user, I want a settings tool that lets me set the current board size, so that I can adjust
the board dimensions explicitly.

Implemented: the Settings button shows the settings section in the list area: width/height inputs
in pads (1–250 per side — the pad grid draws one element per pad, so enormous boards would
crawl), with an inch read-out alongside (0.1" pitch), plus the app preferences ("Shift to
highlight", Story 8.1 — the PerfDraw menu that used to hold them is gone). Board values apply to
the active design's board immediately. Shrinking does not delete or move items outside the new
bounds — they stay part of the design, and auto-expansion on placement (Story 3.3) still applies;
the view re-clamps to the new board.

**Story 9.5 — Component list** (implemented)
As a user, I want a list of the components placed on the active design — reference designator,
part type and pin count — shown alongside the net list in the toolbar, so that I can review what
is on the board at a glance and find a part by its reference designator without hunting around
the pad grid. Hovering a row highlights that component on both board panes, the same pattern as
the net list (Story 7.3).

Implemented: the bottom strip's two lists stack in the left toolbar — "Components" above "Nets"
(the net list moved here in Story 9.1, so "alongside" is the shared strip). Each row shows the
instance's reference designator (falling back to the library name for pre-designator saves), the
instance name (Story 5.5 — the part's name by default, renamed per placement), and the pin count,
sorted by reference with natural ordering (U2 before U10) and the
count falling back to an em dash when the library part is missing. Wiring-tool pins — the
library's "Pin" part, TPs — are left out: they are solder joints the net list already shows, not
parts to find. Hovering a row rings that component's pins on both board panes through the shared
`hoverComponentId` (the rings are independent of the net highlight, which lights up a different
layer), and clicking a row pins/unpins the component — Ctrl/Cmd-click adds, Story 8.4 — so the
row is also a Delete target and a multi-selection member, and Delete/undo work unchanged.
Clicking the row's name (and not elsewhere on the row) swaps it for an inline text editor:
typing saves the instance name live, Enter or a click away commits, Escape restores the old
name (Story 5.5) — the press that opens the editor never pins the component. Fix riding along:
the editor's focus-and-select-all on open never actually ran — the input's template ref sits
inside the row `v-for`, where Vue hands over an array, so the focus call threw and the field
opened unselected. The ref is now unwrapped to the one open editor; the tab rename (Story 1.5)
follows the same unwrapping.

**Story 9.6 — Board trimming** (implemented)
As a user, I want to trim an oversized board down to my design, so that the layout has no wasted
margin. A "Shrink to fit" action shrinks the board until the design's bounding box — the leftmost,
topmost, rightmost and bottommost used pad point (component pins, connection pins and wire
endpoints) — sits flush with the board edges: leftmost in the first column, topmost in the first
row, rightmost in the last column, bottommost in the last row; everything placed moves with the
trim so the design keeps its shape. A second option trims the board from any single side (left,
right, top or bottom) while the other three edges stay put. (Distinct from the Story 9.4 size
inputs, which resize the board and leave out-of-bounds items alone.)

Implemented: the Settings section carries the controls under the board-size inputs, labelled
"Resize": a 3×3 arrow diamond whose four edge cells are per-side pairs — the outward arrow adds
one pad row/column to that side, the inward arrow removes one — plus a full-width "Shrink to
fit" button. The former TBD is settled: a side remove takes exactly one unused pad row/column per
press from that side (the board's origin/extent move; every placed item keeps its absolute pad
coordinates), and it is refused — the arrow is disabled, with a tooltip saying why — when that
edge's row/column carries a used pad or the board is one pad deep on that axis. Adding is always
allowed short of the 250-pad sanity bound the size inputs share. "Shrink to fit" snaps all four
edges to the design's bounding box of used pads (every placed pin, via `placedGeometry`, plus
every wire endpoint — Manhattan corners lie on the endpoint box) and is disabled when nothing is
placed or the board is already tight. Each successful resize records one history entry, so a
single Ctrl+Z undoes it. Fix riding along: trimming exposed a latent drawing bug — the bottom
pane's board-body rect used unmirrored coordinates, so after a left trim the green background sat
offset right of the pads; it now draws in the pane's mirrored frame like everything else.

**Story 9.7 — Board labels: part name, pin names, and label toggles** (implemented)
As a user, I want the part name shown along the bottom edge of each placed component and each
pin's name shown beside its pin number, and I want a settings checkbox per label field so I can
turn any of them off, so that the board stays readable no matter how densely it is packed.

Implemented: a placed component draws its **instance name** — the name editable from the
component list (Story 5.5), falling back to the library part name for instances saved before
names existed — centred a hair below the bottom
edge of its body (the reference designator keeps the top edge), and a pin that carries a name
draws it beside its number ("3 Q" style; a nameless pin shows just the number). Where the label
sits and which way it runs is configurable per part (Story 10.7). The Settings
section gains a "Labels" group with one checkbox per label field — **Reference designators**
(the top-edge instance ref), **Part names**, **Pin numbers** and **Pin names** — each toggling
instantly on both panes (and on the see-through footprints, which fade with the rest of the
component). All four default to on; the choices persist with the other settings. Ghost
components draw no labels — the part is not placed yet.

---

### Epic 10 — Component Editor

**Story 10.1 — Editor window layout** (implemented)
As a user, I want a component editor presented as a window containing a 0.1" pitch grid canvas,
a small set of drawing tools (pin and outline), and a frame for entering the part's other
properties, so that I can design new components without leaving the application.

Implemented: File → "New component…" opens the editor as a modal window over the board: the
canvas draws a 0.1"-pitch grid (major lines every 0.5", axes through the origin — the part's
reference pin, the same coordinate frame the board places parts in), middle-drag pans and
Ctrl+wheel zooms like the board panes; the Pin/Outline tool buttons sit in the window header;
the properties frame (Story 10.4) sits alongside the canvas with the selected pin's details
and the Save/Cancel buttons. The editor works on a draft clone — Cancel/Escape/✕ discard it
without touching the library; only a click that starts on the backdrop closes the window.
Escape closes the window (and first clears the canvas selection when something is selected).

**Story 10.2 — Pin tool** (implemented)
As a user, I want a pin tool that lets me place pins on the 0.1" grid in the editor and name each
pin, so that the component's electrical connections are defined precisely and readably.

Implemented: with the Pin tool active, clicking the grid places a pin snapped to the nearest
0.1" intersection; each new pin gets the next unused positive number (numbers need not start at
1 or be contiguous, per Story 4.1). Clicking an existing pin selects it — the properties frame
shows "Pin N" with a name field (the pin's readable name, e.g. VCC; empty means the board shows
just the number) and its coordinates. Dragging a selected pin moves it grid-snapped; Delete
removes it; Escape clears the selection. Pins draw as gold dots with their number/name label.

**Story 10.3 — Outline tool** (implemented)
As a user, I want an outline tool that lets me draw the component's border/outline on the grid, so
that the component's body and extent are shown when it is placed on the board.

Implemented: with the Outline tool active, clicking the grid appends outline vertices (same
grid-snapping as pins); the points draw as a green polygon (filled once three or more points
exist) — exactly the `outline` field the board already renders when the part is placed, in the
part's own coordinate frame. Clicking a vertex selects it (the properties frame shows its
coordinates), dragging moves it grid-snapped, Delete removes it. The outline may be empty (a
part with no drawn body) or three points or more; one or two points are refused at save time.

**Story 10.4 — Part properties** (implemented)
As a user, I want a properties frame for entering the part's name, category (including nested
categories), label, and any other relevant part properties, so that the component is complete and
lands in the right place in the top menu bar.

Implemented: the properties frame beside the canvas carries the part's Part Name (marked with a
red `*` — mandatory, Story 4.1), Part Number, Part Source, Category, Ref prefix and Description.
Part number and part source are free-text fields for the manufacturer/ordering number and where
the part comes from; both are optional and ride along in exports and imports. The category is a
single " / "-separated path input — "ICs / DIP-14"
types nested categories, and empty means "(Uncategorized)"; the path drives the top menu tree
exactly like an imported part's. The input offers a dropdown of existing categories: every
path used in the library plus all of its prefixes (a part filed under "ICs / DIP-14"
contributes both "ICs" and "ICs / DIP-14"), deduped and sorted — picking one fills the
field, typing a brand-new path still works. The ref prefix is the Story 5.4 override (empty
= inferred from name/category). The frame doubles as the selection inspector: the selected
pin's name and coordinates, or the selected outline point's coordinates.

Riding along: placed-component labels now anchor to the part's drawn geometry — centred over
the bounding box of its outline and pins, a hair off the top border — instead of the
component origin, which is arbitrary for editor-made parts (the label used to land
mid-body). Applies to every placed part, both panes.

**Story 10.5 — Save to library** (implemented)
As a user, I want saving a component to update the in-memory library model immediately (with a
randomly generated GUID assigned to new components) and to offer exporting the library as a JSON
download, so that new components are instantly usable in layouts and the library can be persisted
on demand.

Implemented: "Save to library" validates the draft under the Story 4.1 rules (part name required
— the red `*` field, refusal lists "The part needs a part name.", at
least one pin, pin numbers positive integers and unique, outline empty or ≥3 points) and refuses
with the error list shown beside the buttons when anything fails. A valid draft is written into
the in-memory library immediately — a new part gets a random GUID (`crypto.randomUUID`), so it
appears in the top menus and is placeable at once (verified: a one-pin part placed on the board,
showing in the component and net lists) — and is recorded as a library override, so it survives
reload. Persistence on demand is the existing File → "Export library…" (Story 4.3), which
carries the new part like any other.

**Story 10.6 — Edit existing components** (implemented)
As a user, I want to open an existing library component in the editor and modify it (keeping its
GUID), so that I can fix or improve components over time; saved changes update the in-memory
library and the top menu bar.

Implemented: every row of the manage-library dialog (Story 4.5) carries an Edit button opening
the editor on that part — the draft is a plain deep clone, so cancelling leaves the library
untouched, and saving keeps the part's GUID, updating it in place (also recorded as an override,
so the edit survives reload and travels in exports). Because placed instances resolve their
geometry through the library by GUID, an edited part's placed instances pick up the new pins and
outline immediately; the top menus refresh with the new name/category. Saving also resurrects a
tombstoned part (saving is an explicit act). Exactly one editor window exists at a time: while
the manager is open it hosts the editor itself, and the File menu's editor instance stands down
(two mounted copies would stack — and their same-named radio groups would uncheck each other,
as the pin-label controls in Story 10.7 uncovered).

**Story 10.7 — Pin label anchor and text direction** (implemented)
As a user, I want to configure where a part's pin number/name labels sit relative to each pin
and which way the text runs, so that dense parts can label their pins without collisions.

Implemented: the component editor's properties frame gains a "Pin labels" control with two
radio clusters and a live preview. The **anchor** control is a 3×3 grid of radio buttons on a
pin: the centre cell is the pin itself, and the other eight sit half a pitch away in the
surrounding directions (top-left through bottom-right); the selected cell is the label's anchor
point (default: bottom right). The **direction** control is a diamond of four radio buttons
around the anchor point — up / left / right / down — choosing which way the text runs from it:
right and left are horizontal (the text starts, resp. ends, at the anchor), up and down are
quarter-turn rotations (the text runs up, resp. down, from the anchor). Default: right. The
selected button fills its whole cell — obvious at a glance — and each control's factory default
is additionally ringed: filled = "selected now", ring = "default", ring + fill = the default is
in use. A small
sample-pin preview shows the current combination as it will draw. Both settings are per library
part (`pinLabelAnchor` / `pinLabelDirection` in the library JSON, defaulted and validated on
load/import like every other field), and every placed instance of the part draws its pin
numbers/names through them on both panes. Placement is screen-relative — both panes place a
label identically, the same convention as every other board label (labels read normally through
the board; they are annotations, not silkscreen). The board renderer and
the editor preview resolve placement through one shared helper, so the preview is what the board
draws. The Settings label checkboxes (Story 9.7) still gate whether pin labels draw at all.

### Epic 11 — Board Views

**Story 11.1 — Single-side view** (implemented)
As a user, I want to look at one board side at a time full-width, so that dense boards get more
room per pane when I'm working on one side.

Implemented: a toggle button at the right of the top menu bar switches between the two views. In
the classic view (both panes side by side) the button reads **Single**; clicking it switches to
the single-side view and the button becomes **Both**, which switches back. Single view shows one
pane under a nested **Top / Bottom** tab pair (the tabs sit above the pane; the hidden pane stays
mounted, so each side keeps its own zoom/pan state across switches). View mode is session-only UI
state, like the toolbar panel — the design is untouched. The shortcut bar lists the new keys.

**Story 11.2 — Board-view shortcuts** (implemented)
As a user, I want keyboard shortcuts for the board views, so that switching sides doesn't need
the mouse.

Implemented (board workspace key handler, Ctrl on Windows/Linux and Cmd on macOS):
**Ctrl+S** switches to single-side view, **Ctrl+B** back to both-sides view, and in single view
**Ctrl+1** / **Ctrl+2** select the Top / Bottom tab. The handlers `preventDefault()` so the
browser's own save dialog / tab-switch doesn't fire alongside, and they stay out of text fields
and component/wire drags, like the undo shortcuts. (One caveat: some browsers reserve Ctrl+1/2
for their own tab-switching and may not yield them to the page.)

---

### Epic 12 — Phase 2: Board Configuration & Multiple Boards

Phase 2 stops treating "the board" as a fixed 0.1" rectangle and starts treating it as a
configurable object: its size can be frozen or picked from real-board presets, its border,
hole spacing and pad sides can be configured, a design can hold more than one board, and
non-rectangular layouts like solderless breadboards become drawable.

**Story 12.1 — Lock the board size** (implemented)
As a user, I want a checkbox in the settings section that fixes the board at its current
size, so that placing a component near an edge no longer auto-expands the board (Story
3.3). While locked, an off-edge placement is NOT refused — the component commits exactly
where it was clicked, hanging off the edge — the board simply does not grow. Occupied-pad
refusals (Story 5.3) are unaffected. Moving components is unaffected too: moves never
grew the board anyway (making them expand it is Story 12.9). The checkbox lives with the
other settings (Story 9.4), persists across sessions, and is per design — a locked board
belongs to that design, not the app. (Promoted from the Future Ideas note of the same
name; that note is now this story.)

Implemented: the lock is a `lockSize` flag on the board itself — saved with the design
(layout file + localStorage, defaulted to off for designs saved before it existed), so it
is per design and travels with exports. A "Lock size" checkbox sits under the board-size
inputs in the Settings section. Enforcement is one condition in the placement path: with
the lock on, the placement skips `fitPlacement` (Story 3.3's auto-expansion) — the
component commits where it was clicked, hanging off the edge, and the board keeps its
dimensions. Nothing else changed: occupied-pad refusals still refuse, moves commit where
dropped as before (moves never expanded the board — that is Story 12.9), and explicit
resizes (size inputs, resize arrows, later presets) apply while locked, per the story.
An earlier iteration refused off-edge placements and moves while locked; the user revised
the policy before commit — placing and moving off the board stay allowed, only the
automatic growth stops.

**Story 12.2 — Board size presets** (implemented)
As a user, I want a selection of board-size presets in the settings section, so that I can
start from a real board I own instead of typing pad counts. The first presets:

- 6" × 4" perfboard — 56 × 36 pads
- 4" × 3" perfboard — 36 × 26 pads
- 30 cm × 20 cm perfboard — 114 × 77 pads

The pad counts are the accurate ones, taken from measuring real boards: the quoted physical
sizes are the boards' overall dimensions, which include a border whose width differs between
boards — so the presets store pad counts only, and the inch/cm read-outs (Story 9.4) show
the pads' extent, not the physical board size. Picking a preset sets the active design's
board size (one undo entry, like the Story 9.4 size inputs); with size lock on (Story 12.1)
a preset that would shrink the board still applies — locking guards against *automatic*
growth, not an explicit resize. The preset list is extensible; more real boards get added
as entries, not as new stories.

Implemented: a "Preset" dropdown sits under the size inputs in the Settings section, with
the three presets above as options and a "Choose a board preset…" placeholder. Picking one
clamps to the 250-pad sanity bound, applies width and height to the active design as a
single history entry (nothing recorded when the board already matches), and the dropdown
snaps back to its placeholder — a preset is an action, not a standing value, since the
board can be edited away from it. Works while the size is locked, per the story. The
preset list is a plain array in the toolbar component; adding a board is one entry.

**Story 12.3 — Configurable border size** (implemented)
As a user, I want to configure the border around the pad grid, so that the board draws its
unused margin the way the physical board looks — some boards carry a wide unused rim and
some almost none. The border is the empty margin drawn around the pad field, in pad pitches,
per side or uniform; it affects rendering and the board's drawn extent only — pad
coordinates, snapping and auto-expansion (Story 3.3) are unchanged, and a preset's border
(Story 12.2) is just the starting value the user can then tune. Defaults keep today's
look, so existing designs render identically.

Implemented: the border is a per-side `border` object on the board — `top`/`right`/`bottom`/
`left` in pad pitches, saved with the design, all defaulting to 1.5 (the margin boards have
always drawn), so old files and existing designs render exactly as before. The Settings
section carries a "Borders" group under the preset dropdown: four number boxes (0–10,
half-pitch steps) arranged in the same 3×3 diamond as the Story 9.6 resize arrows — top
above, left/right in the middle row, bottom below — each box editing its side live; nonsense
snaps back. Both panes' board-body rects resolve through the four values, the bottom pane
keeping its mirrored frame (the physical right border lands at the mirrored left). Being
rendering-only, changing a border records no history entry. Files saved with the earlier
uniform-number form load as all-sides-equal; anything malformed falls back to 1.5. Fix
riding along: the body rect always spanned `width + 2 × margin` instead of
`width - 1 + margin`-based extents, so the right and bottom margins drew a pitch fatter than
the left and top on every board (long-standing, mirrored on the bottom pane) — each margin
now measures from the edge pad centres, independently per side.

**Story 12.4 — Configurable hole spacing** (implemented)
As a user, I want to set the board's hole spacing (pad pitch), so that the board can state
the grid it really is — some perfboards use 0.2" or metric pitches, not just 0.1". Pitch is
a per-board property with 0.1" as the default. Decided scope: the pitch drives the board's
physical identity and read-outs — geometry stays modelled in pad pitches, so a pitch change
never moves a single pad, and the board's inch read-outs and size tooltips state its real
size. Components on other grids are the follow-up stories: the part model carries a pitch
field as plumbing (every current part is a 0.1" part), the parts menus grow a pitch filter
(Story 12.10) and the component editor a pitch setting (Story 12.11). Saved data stays
readable: designs without a stored pitch load as 0.1", exactly like today. This is the
generalization the Future Ideas notes "Configurable units"/"Configurable board pitch"
sketched; those notes are now this story and its follow-ups.

Implemented: `pitch` (inches per pad) is a field on the board, saved with the design and
defaulted to 0.1 for old files. The Settings input for it is HIDDEN for now (user decision)
— the handler and bounds (0.01–1") stay in the component, ready to re-show with the pitch
work (Stories 12.10/12.11); until then every board is 0.1" unless a saved design says
otherwise. The inch read-out and the size
inputs' tooltips resolve pads through the pitch (56 pads read 5.6" at 0.1" and 11.2" at
0.2"), and the size hint line shows the board's live pitch. Rendering, snapping, placement
and the layout geometry are untouched — they were and remain in pad pitches, which is what
makes the change safe for every existing design. On the part side the plumbing is in:
`LibraryComponent` carries a `pitch` field (default 0.1, normalized on every load path —
bundled, imported and stored overrides), the editor's empty draft sets it, and exports
carry it; nothing reads it yet except storage, by design — Stories 12.10/12.11 give it
consumers.

**Story 12.5 — Which sides have pads** (implemented)
As a user, I want checkboxes for the top and bottom sides specifying which sides of the
board carry pads, so that single-sided boards draw (and wire) the way they really are. A
"pad" here is the golden copper ring; the black drill hole is a separate thing (see the
Render-holes follow-up below). Both side boxes checked is the default and the double-sided
look. With one side unchecked, that side loses its golden rings — but pins, parts, wires
and labels all still draw, and copper connects to pins on both sides exactly as before, so
the normal use is parts placed on the pad side and wiring run on the other side, which is
what makes single-sided boards usable for that style of design. Component placement needs a
pad: a placement click on a padless side is refused (the part stays pending, like any
refused placement), and wiring connects through pins and auto-placed joint pins rather than
through pads there. A design saved before this existed loads with both sides on. Per-board
setting, saved with the design.

A follow-up checkbox, **Render holes** (on by default), is the master toggle for the black
drill holes, on both sides, independently of the golden rings. The two switches combine per
pad: ring + hole draws the classic gold ring round a dark centre; ring with the hole off
draws the golden pad filled in (solid copper, no black dot); hole with the ring off draws
just the black dot; neither draws nothing. This gives a quick way to hide the hole grid, or
to show a pad side without copper rings, without touching the other switch.

Implemented: `padsTop` / `padsBottom` on the board (default true both), saved with the
design; files without the fields load with both sides on — only an explicit false turns a
side off. A "Pads" group with the two checkboxes sits above Lock size in the Settings
section. Each side's box drives that pane's golden-ring rendering and the placement rule:
the single enforcement point is the placement path (a padless side has no pad, so a
through-hole part cannot land there); wire clicks, vias, taps into existing wires and pin
dragging all work on a padless side unchanged, and net tracking needs no changes — it
already unions wire ends with the pins soldered at their coordinates, pad or not. Toggling
is a configuration act, not an edit: no history entry, and existing copper is never touched.

The Render-holes toggle is a `showHoles` field on the board (default true), saved with the
design; files without it load with holes on — only an explicit false hides them. A
"Render holes" checkbox sits directly above the Pads group. It is passed to both panes and
governs only the black drill holes. The pad mark is drawn as two independent pieces so the
switches (and the sizes) stay apart: the golden ring follows the side's box — hollow
(`.pad-ring`) when the holes are on, solid copper (`.pad-solid`) when they are off — and
the black hole is a separate circle (`.pad-hole`) drawn over the ring centre or alone on a
padless side. The hole is deliberately smaller than the pad: its radius is 60% of the pad's
(`HOLE_RADIUS = PAD_RADIUS * 0.6`), and the ring is re-sized to match — its inner edge is
pulled in to meet the hole exactly (no board showing between the dot and the copper) while
its outer edge keeps the pad's original footprint, so the copper reads as a proper annulus
around a compact drill hole and a placed pin (slightly larger than the hole) still covers
it cleanly. Placement still reads only the pad-side boxes, so a board can show holes on a
side while refusing placements there if that side's pad box is off.

**Story 12.6 — Multiple boards in one design** (implemented)
As a user, I want a design to hold more than one board, so that a project like a main
board plus a daughter board lives in one design instead of two. Each board keeps its own
pad grid, size and configuration (Stories 12.1–12.5) and its own contents — placed
components, wires, nets — while the design keeps the shared things: net names, tab title,
undo history. The design document format gains a boards array with a defensive parse: a
v1 file with no boards field loads as today's single board, and old versions never read
new fields they don't know. How boards are displayed side by side and how wires may connect
between them (the Future Ideas note "Wire board to board") were originally out of scope
here; the Decided notes below pull both into this feature.

Decided (stacking and layout): boards stack vertically in one shared design space.
Adding a board pops it in **one pad clear of the board below's border** — the no-overlap
rule protects the whole drawn body, borders included (revised from the original "one pad
above the board below", which let the new board's border overlap the lower board's once
borders joined the rule), so the new board's lower border sits one pad above the lower
board's upper border; with the default 1.5-pad borders that is 39 pads above the lower
board's origin. All boards share
the same pad grid, and the workspace fits its zoom/viewBox to the **union** of all boards.
Each board keeps its own origin, size, template and contents — placed components and wires
move into the board object — while the design keeps the tab title and the snapshot-based
undo history, so adding, removing, resizing and dragging a board are each one undo entry.

Decided (no overlap, one rule): boards may never overlap — **borders included**: the rule
protects each board's whole drawn body, its pad field plus its border margin, not just the
pad field (revised from the original pad-field-only rule; the user asked for the borders to
be protected too). A board is dragged by its border and carries its components and wires to
the new grid position; a drop whose body would intersect another board's body **cancels the
move** (reverts to the original position). Borders that merely touch do not overlap. The
same rule governs every other mutation: size changes and placement auto-grow are rejected or
reverted when they would bring a body into a neighbour's body rather than allowed to overlap.
Shrink-to-fit only shrinks, so it can never create an overlap.

Decided (board names): the first board is named after the design itself and its name field
stays hidden in the settings — the design name already shows on the tab. Once a second
board exists, the added boards get visible name fields, each defaulting to the design name
plus an incrementing number, counting up from the highest number in use. A board's name
titles its settings block, its component block, its net block, and its section of the
net-list export.

Implemented (board name labels): once a second board exists, each board also wears its
name on the canvas — drawn off the board's **top-left** corner on the top pane and its
**top-right** on the bottom pane. The bottom pane reflects the whole design, so the label
hangs off the reflected body's screen-right edge (the reflection of the physical left
edge). The first board's label falls back to the design title, the same `name || title`
fallback the lists use. Single-board designs draw no label — the board is the design. The
labels are annotations: they follow the board when it is dragged and are not interactive;
renaming stays in the settings' name field.

Decided (cross-board wiring): the Future Ideas note "Wire board to board" moves up into
this feature — a wire may run from a pad on one board to a pad on another. Cross-board
wires go into their **own single net list** (one block for the whole design, with the usual
rename affordance and per-list "Net N" numbering) and are **not appended to the per-board
nets** of their endpoint boards; each board's own nets keep per-board numbering. The
net-list export gains one titled section per board plus a cross-board section. Highlighting
merges across the layers transitively — simple enough to include: hovering or selecting a
net highlights every net electrically connected to it through a shared pad (board net to
cross-board net to another board's net, and onward), via a pad-sharing adjacency over all
nets with the closure computed at highlight time.

Implemented (data model, multi-board rendering, Add board, cross-board wiring): the design
document format now
carries a `boards` array — each board holds its own settings, template, components and wires,
plus a name — with a defensive parse: v1 files with a single board load as a one-board design,
and the serializer keeps writing the legacy single-board mirror of the first board so old
versions still read new files. **File > Add board** stacks a new board one pad clear of the
topmost board's border (aligned to its origin, named "<design> N" counting up from the
highest suffix in use; one undo entry), and the workspace reframes to show every board when
the new one would otherwise be off-view. Both panes render all boards: the view fits, clamps, zooms and pans to
the union of the boards' pad fields, and the bottom pane reflects the WHOLE SET through one
design axis — the arrangement seen from underneath, an E reads as a 3 (see the note on
Story 3.5). The
board under the cursor is the working board: placement, wiring, joint pins, drag and delete
all target the board containing the point (outside every board, the first board answers, as
before), reference designators number per board, and wires/components are found across all
boards by id. Nets are computed per board and listed in per-board blocks titled with the
board's name. Boards **drag by their border margin** (select mode): a press on the margin
travels with the board, carrying its components and wires to the new pad-grid origin as one
undo entry; Escape, or a drop whose body would land on another board's body, cancels the move
and snaps the board back — boards never overlap, borders included. The no-overlap rule
protects each board's whole drawn body (pad field plus border margin), so it guards every
other mutation too: the size inputs, perfboard presets, grow buttons and shrink-to-fit refuse
a frame that would reach a neighbour (the grow buttons disable, the breadboard dialog warns
and refuses), and placement auto-grow is refused with the part committing hanging off the edge,
exactly as on a locked board (the settings blocks, the delete-board button and the per-board
list blocks landed with Story 12.7's UI work, noted there). Cross-board wiring is implemented
per the Decided note: a wire whose endpoint lands in another board's pad field is a
cross-board wire; the nets holding them are lifted out of their home board into the design's
**single cross-board net list** — its own block in the net list, with the usual rename
affordance and "Net N" numbering that restarts for the list as a whole — and are **not
appended to the endpoint boards' own nets**. A cross-board net holds **only the off-board
wire segments and the pins they join** — one computation over every cross-board wire in the
design (they chain through a shared pad on an intermediate board), with the pins of every
board they touch and no template copper, so a ground link between two boards shows as the
single wire between the two ground pins, never as either board's whole ground plane. Each
board's own nets compute from its own copper minus the cross-board wires, so its plane stays
whole on it. The net-list export gains one titled section per board (the board's
name) plus a "Cross-board" section; a section title leads its section and a blank line
separates sections. Highlighting merges: hovering or selecting a net highlights its
pad-sharing closure — every net electrically connected to it through a shared soldered pad,
transitively (board net to cross-board net to another board's net, and onward) — computed at
highlight time, in both panes and the net list. A via tip passes over a pad without
soldering, so via-only sharing never connects two nets. Dragging a board keeps cross-board
connections alive: a cross-board wire's far end is anchored in the pad field it solders
into, so moving the home board stretches the wire across to its neighbour instead of
dragging that end off the connection, and moving the anchored-in board carries the anchored
end along (anchoring is judged at the press frame, so a drag sweeping over a neighbour
never pulls the neighbour's wire ends with it); the wire's bend point is copper on its home
board and travels with it.

**Story 12.7 — Multi-board config UI** (implemented)
As a user, I want a configuration UI for a design's boards — so that I can add a board,
remove one, and pick which board I am working on, and each board's settings (size, lock,
border, pitch, pad sides) are reachable. A board selector (tabs or a list) chooses the
active board; the settings section edits that board's configuration; adding a board starts
it at the defaults (or a preset, Story 12.2). Removing a board is destructive and asks for
confirmation. The UI follows the established patterns — the tab bar for selection, the
toolbar settings section for configuration — and pairs with Story 12.6's data model. The
selector approach is superseded by the Decided note below.

Decided (config UI): there is no board selector — all boards are always visible in both
panes, and the board under the cursor is implicitly the working board: placement, wiring
and selection target the board whose rectangle contains the pointer. The settings section
becomes **one block per board**, in board order. Each block starts with the board's name
field (hidden on the first board, per Story 12.6), then duplicates that board's full
settings from the **preset/template picker** (a design may mix breadboards and perfboards)
down to the shrink-to-fit button, and ends with a **delete board** button. Delete confirms
through the established dialog pattern and removes the board with its components and wires;
the last board cannot be deleted. Adding a board lives in the File menu ("Add board") and
stacks per Story 12.6's rules. The component list and the net list are likewise duplicated
per board, each titled with the board's name, alongside the single cross-board net list.

Implemented (Add board, per-board settings, delete board, per-board lists): **File > Add board** is
implemented — it stacks a new board per Story 12.6's rules (one pad clear of the topmost
board's border, aligned origin, incrementing name, one undo entry) and both panes render every board (see
Story 12.6's in-progress note). The settings section is now **one block per board**, in board
order: every setting from the size inputs down to shrink-to-fit edits that block's board only,
the added boards' blocks open with a name field (the first board's stays hidden — the design
name shows on the tab; a rename is a label edit, no undo entry, and an empty name snaps back),
and each block ends with a confirmed **Delete board** button — the board goes with its
components and wires, plus any wire on another board ending on its pads, as one undo entry,
and the last board cannot be deleted (the button is gone). Trimming is per board too: a
board's used-pad bounding box is its own contents', never a neighbour's. The component list
and the net list are likewise **one block per board**, titled with the board's name (a
single-board design keeps its plain "Components" / "Nets" headings); the net list's filter
applies across all blocks, and multi-board designs add a **Cross-board** block after the
boards' — the design's single cross-board net list (Story 12.6's Decided note; a
single-board design has no cross-board wires, hence no block). The net-list export carries
one titled section per board plus the cross-board section, and highlighting merges across
the layers (Story 12.6). One deviation from
Story 12.8's text: a board stacked above the first one keeps its origin when switched to a
breadboard — the (0, 0) reset would drop it onto its neighbour. Board dragging with the
no-overlap rule has landed (noted under Story 12.6).

**Story 12.8 — Solderless breadboard layouts** (implemented)
As a user, I want to lay out a solderless breadboard in PerfDraw — the two common sizes:
**full-size** (830 tie points; roughly 6.5" × 2.2" / 165 × 55 mm, 63 columns of tie-point
rows split by the centre channel, plus power buses along both long edges) and
**half-size** (400 tie points, the MB-102 style; the same layout at about half the
columns, roughly 3.3" × 1.7" / 84 × 44 mm) — so that breadboard prototypes can be drawn
and wired alongside perfboards. A breadboard is not a plain pad rectangle: its tie points
come in connected strips of five (a column's a–e and f–j rows are each one node), the two
banks are separated by the centre channel sized to straddle a DIP, and the power buses run
in groups of five along the edges — so this story will need a board-template notion (the
Future Ideas note "Board templates") that supplies the pad grid *and* the built-in
connections, plus rendering for the channels and bus markings.

Decided (approach): the breadboard's connectivity is **not** faked with wires — a full-size
board would drag ~140+ wires into every design, net list and undo history, and each would
be deletable like any wire. Instead the board template carries **internal connections**:
lists of pad coordinates that are always one node (each tie-point strip of five, each bus
group). `computeNets` (Story 7.1) takes those groups and unions their pad clusters up
front — the same union-find the wires already use — so a wire or component pin landing
anywhere in a strip or bus joins that net automatically, and the net list, naming, filter,
highlighting and export all understand breadboards through the one shared net computation
with no further changes. Perfboards simply have no internal connections.

Decided (empty strips in the net list): the net-list filter (Story 7.5) grows this case —
with the checkbox checked, a net that consists *only* of untouched template copper (an
empty strip, bus or bare pins with no wires) is hidden; the moment a wire or placed pin
solders into it, it appears. **The filter checkbox defaults to checked** (it was
session-only and unchecked before; it now also persists like the other settings).

Decided (geometry — stored templates): both sizes stay on the 0.1" grid, and the template
is **stored data** — bundled template files listing every hole's coordinates plus the
internal-connection groups, generated by a repo script (the `scripts/` pattern), not a
parameterized generator or hard-coded constants. The row layout across the board's width
is 20 rows: **2 bus rows, 2-row gap, 5 tie rows, 2-row centre gap, 5 tie rows, 2-row gap,
2 bus rows**. Along the length, the **full-size is 63 columns** and the **half-size
(MB-102 style) 31 columns**. Bus rails run in groups of five with gaps between groups, and
the group run is **centred** on the board — the generator computes the groups that fit and
splits the leftover columns evenly, leaving a two-column margin at each end on the full size
and one on the half size.

Decided (order): **breadboards come first**, as a board template on today's single-board
design. Multi-board (Stories 12.6/12.7) comes later; its boards array simply wraps the
existing board, so landing 12.8 first costs no rework.

Decided (bus groups): **fixed per template** — users cannot merge, split or bridge bus
groups in the UI. The common real-world case still works without editing: a short wire
drawn across a gap solders into both neighbouring groups and the union-find merges them
into one net. Revisit only if the rare cut-rail case actually comes up.

Decided (integration — preset list): a breadboard is **selected from the Settings Preset
dropdown** alongside the perfboard presets — one list, the breadboard template an entry. A
perfboard preset still resizes the rectangle and clears any breadboard template back to
plain; a breadboard entry opens a confirm dialog instead of applying directly, because the
board's whole pad layout changes.

Decided (confirm dialog — Clear board): the confirm dialog carries a **"Clear board" checkbox,
checked by default**. Checked, the switch clears the parts and wires — a perfboard layout does
not map onto a breadboard's strips — so clearing is the safe default; unchecked, they stay in
place. The dialog is the app's overlay/dialog chrome (the library-manager pattern): this is
the one confirm that needs a checkbox, so it is a small dialog rather than `window.confirm`.

Decided (geometry — idealized): the breadboard geometry is **idealized** — it sits on the
0.1" grid and reads as a breadboard, but it is not millimetre-perfect against any one
physical board. The tool is for relative layout and nets, not physical accuracy, so "as long
as it looks like a breadboard" is the bar.

Decided (fixed size): a breadboard runs **fixed** — no resize, no auto-grow, no trim; the
size inputs, resize arrows and shrink-to-fit all stand down. Needing more holes means adding
boards (Stories 12.6/12.7), the stated path for outgrowing one. The perfboard presets remain
available to switch back.

Implemented: a breadboard is a **board template** — bundled static JSON generated by
`scripts/make-breadboard-templates.mjs` (the `scripts/` pattern) and imported at build time,
never fetched like the runtime-editable library, so a saved design's breadboard always
resolves. `BoardState.template` holds the template id (`''` = the plain perfboard rectangle),
saved with the design and normalised defensively — an unknown or renamed id falls back to a
perfboard, never a crash. `resolveBoard` returns the board's pads and its internal connection
groups in physical coordinates; `computeNets` takes those groups and unions each group's pad
clusters up front on the same union-find the wires already use, so a wire or a placed pin
landing anywhere in a strip or a bus joins that net automatically — the connectivity is the
template's copper, not wires, and a perfboard simply has no groups. Each net carries its
template copper as `templatePads` (template copper, not soldered points, so it never joins
`pads`): that gives a net of only untouched copper a stable, unique identity (the net-list
filter would otherwise collide on an empty key) and lets hover highlight light the whole
strip, not just its soldered ends. The net-list filter — now **persisted and default-checked**
(it was session-only and unchecked) — hides nets made of only untouched template copper; the
net-list export skips those too, since there are no connection points to list (a refinement
beyond the story's "no further changes": ~166 empty strips would otherwise export as empty
`Net N:` lines). Rendering draws the template's holes, the centre-channel groove and the
red/blue bus rail lines under the pads, with the bus groups centred on the board. Picking a
breadboard in the Preset dropdown opens the confirm dialog; applying it is **one undo entry**
that sets the template, size and origin, clears the parts and wires when the box is checked,
and drops the view to the **single-pane** view — a breadboard is worked one side at a time
(session view state, like any view switch, not part of the undo entry). The fixed size gates
the placement auto-grow and disables the size inputs, resize arrows and trim.

**Story 12.9 — Moving a component off the board expands it** (not implemented)
As a user, I want that when I drag a placed component and drop it partly or fully off the
edge of the board, the board auto-expands to fit it — exactly as if I had placed it there
as a new component (Story 3.3) — so that growing a layout by moving parts doesn't require
resizing the board by hand first. The drop is refused, as today, when any of the component's
pins would land on another component's pin; only the board's edge is what changes. With the
size lock on (Story 12.1) the board stays put — an off-edge move commits with the component
hanging off, exactly like a locked placement. The expansion is part of the same undo entry
as the move, so one Ctrl+Z puts the component back and the board back together.

**Story 12.10 — Pitch filter in the parts menus** (not implemented)
As a user, I want the component menus to know about part pitches, so that a library holding
parts on different grids (0.1", 0.2", …) stays usable: a pitch filter in the menu area narrows
the visible parts to the grid I am working on. The part model already carries the pitch
(Story 12.4's plumbing); this story gives it a consumer — the dynamically generated menus
(Story 4.2) filter or group by pitch, defaulting to showing everything. Placement behaviour
for a part whose pitch differs from the board's is a separate decision to make here (warn,
refuse, or place as-is in pad units).

**Story 12.11 — Pitch in the component editor** (not implemented)
As a user, I want to set a part's pitch in the component editor, so that parts on grids
other than 0.1" can be authored: the properties frame (Story 10.4) gains a pitch field, the
editor's grid canvas spaces its pins at the part's pitch, and saving stores it on the part
(the field Story 12.4 plumbed in). Validation follows the part rules — a positive pitch or
the 0.1" default.

---

## Technical Notes

- **Hosting:** development may use a dev server, but the app must be testable from plain static
  files — no server-side processing and no absolute-path assumptions (use relative paths for the
  library folder and assets). Because plain HTTP hosting (e.g., a LAN server) is an insecure
  context in the browser, avoid secure-context-only APIs: `crypto.randomUUID()` is unavailable
  there, so runtime IDs go through a `uid()` helper that falls back to a v4 UUID built from
  `crypto.getRandomValues()`.
- **Favicon:** `public/favicon.ico` — a green board rectangle with four gold pins in a 2×2
  pattern, a tiny four-hole board; the pin gold is the board's own `#f2d374` and the green is
  the board green brightened a step so the rectangle reads at 16 px. Generated by
  `scripts/make-favicon.mjs` (plain Node, no dependencies: supersampled rendering packed into
  16/32/48 px BMP-entry ICOs) — re-run it after tweaking colours or geometry. `index.html`
  references it with a relative href, so the dev server, plain static hosting and the nginx
  container all serve it with no 404 and no Dockerfile change.
- **Storage:** localStorage for persistence (layouts + library); JSON file download/upload for
  sharing and backup.

## Future Ideas (not planned for v1)

- Electrical rule checking (e.g., short detection) — no plan at this time.
- ~~Lock the board size~~ — promoted to Epic 12 (Story 12.1).
- Configurable label orientation/placement in the component editor — the author of a part picks
  where (and which way up) the reference designator and part name sit on the body, instead of
  every part inheriting the fixed top/bottom-edge anchoring of Story 9.7. (Pin number/name
  labels already have per-part anchor + direction controls — Story 10.7; this is the same idea
  for the two body-edge labels.)
- More default components — grow the bundled library beyond the current samples (common ICs,
  transistors, passive values, connectors) so a fresh install can draw real designs immediately.
- Show the board's physical size — the pad count is known and the pitch is fixed at 0.1", but the
  design never states its real-world dimensions; surface them (e.g. in the board label or settings)
  alongside the inch read-out of Story 9.4.
- Configurable units — partially covered by Story 12.4 (per-board pitch); display units like mm
  remain open.
- ~~Configurable board pitch~~ — promoted to Epic 12 (Story 12.4).
- Board templates (e.g. breadboard) — predefined pad layouts beyond the plain perfboard rectangle:
  stripboard breaks, custom footprints. The breadboard case is now Epic 12 (Story 12.8); the rest
  stays here — templates would supply the pad grid (and possibly occupancy rules) a design starts
  from, instead of every board being a blank 0.1" rectangle.
- ~~Multi-board design~~ — promoted to Epic 12 (Stories 12.6/12.7).
- Wire board to board — direct board-to-board wiring (a wire from a pad on one board to a pad
  on another, collected into a single separate net list with transitive highlight merging) is
  promoted to Epic 12 (Stories 12.6/12.7). What stays here: the richer harness/cable notion —
  named endpoints on each board that join into nets spanning the boards, so a wire leaving
  board A can be tracked to its mate on board B.
- Multiple library folders / custom user libraries — v1 uses a single library folder.
- Net labels drawn directly on the board (naming happens in the net list panel, Story 7.3).
- Backend persistence / multi-user collaboration.
- **Version history — a git-like store for designs.** Story 2.2's undo is a session-only
  snapshot stack behind a small `record()`/`undo()`/`redo()` seam; the natural upgrade is to
  make every edit an immutable commit (full design snapshot + `{ id, parentId, timestamp }`, a
  linear parent chain per design) persisted in IndexedDB — localStorage is too small and
  synchronous. Undo/redo then become pointer navigation along the chain, so history survives
  sessions and any old version can be loaded; a History panel would show the log and restore a
  version by checking it out as a new commit on top (revert semantics — no branches or merges).
  Skip-commit-if-unchanged keeps storage small without content-addressed dedup.