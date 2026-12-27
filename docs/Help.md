# PerfDraw Help

A feature-by-feature guide to using PerfDraw. For the underlying specification, see
[DesignDoc.md](DesignDoc.md); for setup and installation, see the [README](../README.md).

## Contents

1. [The workspace](#the-workspace)
2. [The board](#the-board)
3. [The component library](#the-component-library)
4. [The component editor](#the-component-editor)
5. [Placing components](#placing-components)
6. [Drawing wires](#drawing-wires)
7. [Nets and the net list](#nets-and-the-net-list)
8. [Selecting, highlighting and deleting](#selecting-highlighting-and-deleting)
9. [Moving components and editing wires](#moving-components-and-editing-wires)
10. [The toolbar](#the-toolbar)
11. [Settings](#settings)
12. [Saving and sharing](#saving-and-sharing)
13. [Keyboard and mouse reference](#keyboard-and-mouse-reference)

---

## The workspace

PerfDraw opens as a tab-based workspace: every tab is an independent **design** with its own
board, wires and undo history.

- **File → New design** opens a new tab.
- **File → Add board** adds another board to the current design — see
  [Multiple boards](#multiple-boards).
- Click a tab's name to rename the design; Enter or a click away saves it, Escape cancels.
- Tabs close with the ✕ on the tab; closing a tab discards its undo history.
- The workspace (all open tabs) auto-saves to the browser's local storage continuously, so
  closing the tab or the browser never loses work.

## The board

The workspace shows the board as two panes side by side: the **top side** and the
**bottom side** of the same physical perfboard.

- The grid is a standard 0.1" perfboard pitch; the default board is 27 × 36 pads and grows
  automatically when a component would hang off an edge — unless **Lock size** is checked in
  Settings, which freezes the board so off-edge placements leave it at its size.
- The bottom pane is a mirror of the top — it shows the whole design from underneath, with
  components on the opposite side drawn as faded see-through footprints. The mirror reflects
  the entire arrangement as one piece: an E-shaped layout of boards reads as a 3 from the
  back, and anything spanning boards stays aligned.
- The far side is see-through for the mouse, too: its faded wires and package bodies ignore
  clicks, so near-side copper underneath stays easy to hit. The far side's pins still work —
  drag one to move that package.
- **Zoom:** mouse wheel, anchored at the cursor.
- **Pan:** right-drag. Panning is synchronized between the panes and stays on the same physical
  spot — but the bottom pane is a mirror, so the two drag **opposite** ways on screen: drag the
  top left and the bottom goes right (and dragging the bottom drags the top the other way). The
  reflection runs through the design's middle; vertical panning is not mirrored.

### One side or both

The **Single / Both** button at the right of the menu bar switches views. The default shows both
panes side by side, and the button reads **Single**; clicking it switches to a single-side view —
one full-width pane under **Top / Bottom** tabs — and the button becomes **Both** to switch back.
Each side keeps its own zoom and pan while you switch. Shortcuts: **Ctrl+S** (single), **Ctrl+B**
(both), and in single view **Ctrl+1 / Ctrl+2** jump to the Top / Bottom tab (Cmd instead of Ctrl
on macOS).

### Breadboards

The Preset dropdown also offers two **solderless breadboard** layouts — full-size (63 columns,
830 tie points) and half-size (MB-102 style, 31 columns, 410 tie points). Picking one opens a
confirm dialog: **Clear board** is checked by default, so the switch wipes the parts and wires
(a perfboard layout does not map onto a breadboard's strips); uncheck it to keep them in place.
The whole switch is a single undo step, and the view drops to the single-pane view — a
breadboard is worked one side at a time.

A breadboard is not a plain pad rectangle — it draws the way the real thing is:

- The tie points come in **connected strips of five** — each column's a–e and f–j rows are one
  node. A wire or a component pin landing anywhere in a strip joins that strip's net
  automatically; you never draw the strip connections yourself.
- The two banks are separated by the **centre channel**, sized to straddle a DIP.
- The **power buses** run along both long edges in groups of five, marked with their red (+)
  and blue (−) rails. A short wire drawn across a gap joins the two neighbouring bus groups.

The geometry is idealized — it sits on the 0.1" grid and reads as a breadboard, but it is not
millimetre-perfect against any one physical board; PerfDraw is for relative layout and nets.
A breadboard runs at a **fixed size**: the size inputs, Resize arrows and Shrink-to-fit stand
down, and placing off an edge no longer grows it. Needing more holes means adding boards —
see [Multiple boards](#multiple-boards). The net list hides the empty strips and buses by
default (the filter checkbox, now persistent, is checked); the moment you solder a wire or a
pin into one, it appears.

### Multiple boards

A design can hold more than one board — a main board plus a daughter board, for example.
**File → Add board** adds one: it pops in **one pad clear of the topmost board's border**
(boards never overlap, borders included), aligned to
the same grid, and the view pulls back if the new board would otherwise be off-screen. Each
board keeps its own size, settings and contents; the design keeps the shared things — tab
title, net names and undo history. Adding a board is a single undo step.

- **Both panes show every board**, stacked in one shared space. The bottom pane reflects the
  whole arrangement — the same layout seen from underneath, boards and wires alike.
- **The board under the cursor is the working board.** Placing a part, drawing a wire,
  dragging and deleting all act on the board containing the click — outside every board, the
  first board answers, as before. Reference designators (U0, U1, …) number per board.
- The view zooms, pans and fits to the **union** of the boards.

The Settings section carries **one block per board** (see [Settings](#settings)) — each block
edits that board only, the added boards' blocks open with a name field, and each ends with a
confirmed **Delete board** button: the board goes with its components and wires, plus any wire
on another board ending on its pads. The last board cannot be deleted.

Each board also wears its name on the canvas: off its **top-left** corner in the top pane
and its **top-right** corner in the bottom pane (the mirror flips the side). The first
board's label is the design's name. Labels appear only once a second board exists, and
renaming happens in the settings' name field.

The **component list** and the **net list** likewise carry one block per board, titled with
the board's name, so a multi-board design tells its boards apart at a glance; a single-board
design shows the plain "Components" / "Nets" headings as before. The net list adds a
**Cross-board** block after the boards' — the design's single cross-board net list (see
below). The net list's filter applies across all blocks.

**Boards drag by their border** — the margin around the pad field. In select mode, press on
the margin and drag: the board carries its components and wires to the new position as a
single undo step; Escape, or releasing over another board, puts it back. Boards never
overlap — borders included: the no-overlap rule protects each board's whole drawn body,
pad field plus border margin, so a drop that would bring one board's body into another's
snaps back, and every resize that would reach a neighbour is refused — the grow buttons
disable, the size inputs snap back, and a breadboard switch warns in its dialog. Placing a part near the edge still commits
where you clicked; the board simply does not grow into a neighbour.

**Wires can run between boards.** A wire whose end lands on another board's pads is a
cross-board wire: it stays a wire on the board it was drawn on, but its net joins the
design's single **cross-board net list** — the Cross-board block in the net list — instead
of the endpoint boards' own nets, where "Net N" numbering restarts for the list as a whole.
A cross-board net holds **only the off-board wire and the pins it joins** — a wire linking
two ground pins shows as that one wire between the two pins, not as either board's whole
ground plane; each board's own copper stays whole on its board.
Cross-board nets rename and highlight like any other. **Highlighting merges across the
layers:** hovering or selecting a net lights every net electrically connected to it through
a shared pad — board net to cross-board net to another board's net, and onward — in both
panes and the net list at once. A via passing over a pad without soldering does not connect.
The **net-list export** gains one titled section per board plus the Cross-board section.
Dragging either board keeps the connection alive: the end soldered to a board travels with
it, and the wire stretches across to the other board — it never gets severed.

## The component library

The **Part menus** in the top bar are generated from the component library: one menu per
category, nested categories become submenus. Hovering a menu entry shows the part's description
and category.

- **Placing:** pick a part from a menu and it attaches to the cursor (see
  [Placing components](#placing-components)).
- **File → Import library…** merges a library JSON file into your library. Rules: identical
  parts are skipped, same-GUID parts are overwritten, new parts are added. The result dialog
  reports added / updated / skipped / rejected counts; parts missing the mandatory **part name**
  are rejected and listed by GUID in their own section.
- **File → Export library…** downloads the whole library (including deleted parts) as
  `perfdraw-library.json`.
- **File → Manage library…** lists every part with its category and pin count. **Delete**
  tombstones a part: it leaves the menus, but placed instances keep working (marked "deleted"
  in the component list). Re-importing the part active brings it back. **Edit** opens the part
  in the component editor.

## The component editor

**File → New component…** opens the editor: a grid canvas plus a properties frame.

- **Pin tool:** click the grid to place pins; each new pin gets the next free positive number.
  Click a pin to select it and give it a **name** (e.g. VCC) and see its coordinates. Drag a
  selected pin to move it; Delete removes it.
- **Outline tool:** click to add body-outline vertices (three or more, or none at all). Drag a
  vertex to move it; Delete removes it.
- **Properties:**
  - **Part Name** *(required — marked with a red \***) — e.g. `74HC00`. A part cannot be saved
    without it.
  - **Part Number** — the manufacturer/ordering number, e.g. `SN74HC00N`. Optional.
  - **Part Source** — where the part comes from, e.g. `Digi-Key`. Optional.
  - **Category** — a ` / `-separated path (`ICs / DIP-14`); pick from the suggestion list or
    type a new path. Empty means "(Uncategorized)".
  - **Ref prefix** — override for the instance designator prefix (empty = inferred from the
    name/category, e.g. U for ICs).
  - **Pin labels** — where each pin's number/name label sits and which way it runs. The anchor
    control is a 3×3 grid of dots on a pin: pick the cell half a pitch away from the pin centre
    that the label should anchor to (default: bottom right). The direction diamond (up / left /
    right / down) picks which way the text runs from that point (default: right). The selected
    button is filled; the factory default carries a faint ring, so you can see at a glance
    whether the current pick differs from the default. A small
    preview shows the result as it will draw. This is per part — every instance of it uses the
    same placement.
- **Save to library** validates everything and writes the part immediately — it appears in the
  Part menus and is placeable at once. Cancel/Escape discard the draft.

## Placing components

- Pick a part from a Part menu: a ghost follows the cursor on both panes, anchored so its
  **lowest-numbered pin lands on the pad under the cursor**.
- **Shift+wheel** (or the rotate key) rotates the ghost a quarter-turn before placing.
- Click to place. Placement is **sticky** — the part stays on the cursor for placing copies in
  a row; pick another part or press **Escape** to stop.
- **One hole, one lead:** a placement is refused if any of its pins would land on a pad that
  already carries a pin (from any component, either side). The click simply does nothing.
- Every instance gets a **reference designator** (U0, R1, C2, …) — the next free number for the
  part's prefix — shown above the component.
- Every instance also gets its own **name** (below the component you see the library *part*
  name), defaulting to the part name. Rename it in the component list (see
  [The toolbar](#the-toolbar)).

## Drawing wires

Switch to the **Wire** tool (toolbar button or the wire shortcut key) and:

- **Click a pad** to start a wire; the next click commits it and starts the next segment, so a
  run of clicks draws a connected path. **Escape** ends the chain (committed segments stay).
- **Routing:** Straight or Manhattan (right angles) — chosen in the Wire tool's settings. While
  drawing, **Shift+wheel** flips which Manhattan leg comes first.
- **Left-click a wire end** to solder it to a pad: the joint gets a real connection pin with a
  reference designator (TP0, TP1, …), exactly like a placed part's pin.
- **Right-click** a pad to place a **via** — a free corner that bends the wire without
  connecting to anything.
- **Click mid-span** on an existing wire to tap into it: the wire splits and the new segment
  solders to the pad you clicked.
- Wire **size** and **colour** are tool settings (see below); **Ctrl+wheel** steps through the
  colour palette while the wire tool is active.
- Wires belong to one side of the board; on the other pane they draw faded.

## Nets and the net list

Nets are tracked automatically: every pad connected by wire (through component pins and joint
pins) is one electrical net.

- The **net list** (bottom strip, under the component list) shows every net with its pads.
- **Name a net** by typing into its row; names export with the net list.
- **Filter** — the net list's checkbox (checked by default, and it persists) hides nets with
  nothing soldered into them: those with no soldered joint, and — on a breadboard — the empty
  strips and buses of untouched template copper. The moment a wire or a pin solders into a
  strip, it appears; uncheck the box to see every net.
- **Hover a row** to highlight that net on both board panes; click a row to keep the
  highlight. On multi-board designs the highlight merges: nets connected to the hovered one
  through a shared pad light up too (see [Multiple boards](#multiple-boards)).
- **File → Export net list…** downloads the active design's net list as plain text — one
  titled section per board plus a Cross-board section on multi-board designs.
- Unrouted soldered ends show as red X marks in the net list.

## Selecting, highlighting and deleting

The **Select** tool turns board items into targets:

- **Hover** a wire or pad to highlight its whole net — or, with the "Shift to highlight"
  setting, just the segment under the cursor; holding Shift flips either way.
- **Click** a wire, component, or net-list row to **pin** its highlight (it stays lit after the
  mouse moves away). **Ctrl/Cmd-click** adds to or removes from the selection.
- **Delete** removes everything pinned: a wire (with its via corners), a component (from both
  sides, with its pins), or a net. Undo brings it all back in one step.
- Clicking empty board clears the selection; Escape also returns to Select mode.

## Moving components and editing wires

In Select mode:

- **Drag a component** to move it. Wires soldered to its pins follow the pins to their new pads;
  bare joints, via tips and mid-span passes keep their drawn path. The drop is refused if any of
  the moved component's pins would land on another component's pin.
- **Rotate mid-drag:** press the rotate key or **Shift+wheel** while dragging — the component
  spins a quarter-turn around the point you're holding, which stays under the cursor. Escape
  restores position *and* rotation; one Ctrl+Z undoes the whole move including rotations.
- **Drag a wire's corners or ends** (the small grab nodes that appear on pin-less corners) to
  re-route it onto new pads. Changing routing/bend in the pinned-wire settings redraws it.

## The toolbar

The left toolbar has three exclusive modes plus two always-visible lists:

- **Select** — pick items to pin their highlight (no settings of its own).
- **Wire** — wire tool settings: routing (Straight/Manhattan, plus bend order for Manhattan),
  size (Tiny→Large) and colour swatches.
- **Settings** — see [below](#settings).
- **Component list** — one row per placed component: reference designator, **instance name**
  and pin count, sorted by reference (a multi-board design groups the rows into per-board
  blocks titled with the board's name). Hovering a row rings the component's pins on both panes;
  clicking pins it. **Click the name** to rename the instance inline — every keystroke saves
  immediately, Enter or a click away finishes, Escape reverts.
- **Net list** — see [Nets](#nets-and-the-net-list) (per-board blocks on multi-board designs).

## Settings

The Settings mode carries **one block per board** — a design with several boards shows each
board's settings in its own block, in board order, and each block edits that board only. The
first board's block starts straight with its size (its name field stays hidden — the design
name already shows on the tab); the other boards' blocks open with a **Board name** field and
every block ends with a **Delete board** button, confirmed, that removes that board with its
components and wires (the last board cannot be deleted). A single-board design shows the same
block as it always did. Each block carries:

- **Board size** — width/height in pads (1–250 per side) with an inch read-out.
- **Preset** — pick a real board (6" × 4" → 56 × 36 pads, 4" × 3" → 36 × 26, 30 cm × 20 cm →
  114 × 77) and the board resizes to it in one undoable step. The pad counts were measured
  from physical boards; the quoted sizes include each board's border, which varies. The list
  also carries the **breadboards** — picking one opens a confirm dialog, because the board's
  whole pad layout changes (see [Breadboards](#breadboards)).
- **Borders** — the empty margin drawn around the pad grid, in pad pitches, one box per side
  arranged in a diamond (top above, left/right in the middle, bottom below). Default 1.5, the
  classic look; 0 for boards with pads right at the edge. Purely visual — pads, snapping and
  auto-expansion are unaffected.
- **Render holes** — master toggle for the board's black drill holes (on by default), on
  both sides, independent of the golden pads. The holes are compact dark dots — 60% of the
  pad's width — so the golden ring reads clearly around each one. Checked, the holes draw;
  unchecked, they are hidden everywhere. Parts, pins, wires and labels draw either way.
- **Pads** — which sides carry the golden copper rings (both on by default, the double-sided
  look). A side's box draws that side's golden rings and decides where components may be
  placed: uncheck a side for a single-sided board and placements on that side are refused,
  while parts, pins, wires and labels keep drawing and connecting, so the usual pattern is
  parts on the pad side and wiring on the other side. The two switches combine per pad:
  ring + hole is the classic gold ring round a dark centre; ring with holes off is a solid
  golden pad; hole with the ring off is just the black dot; neither draws nothing.
- **Lock size** — freezes the board at its current size: with the box checked, placing a
  component off an edge no longer grows the board — the component just hangs off the edge
  where you clicked. Explicit resizes (the size inputs and Resize arrows) still apply, unless
  they would overlap a neighbouring board (see [Multiple boards](#multiple-boards)).
  Per design, and saved with the design.
- **Resize** — per-side arrows add/remove one unused pad row/column, plus **Shrink to fit**,
  which trims the board flush around the design. On multi-board designs, growth or a flush
  frame that would reach a neighbour's pads is refused — the arrows disable.
- **Appearance** — "Shift to highlight" (hover scope flip).
- **Labels** — a checkbox for each on-board label field: **Reference designators** (top edge),
  **Part names** (bottom edge — the instance name you edit in the component list, or the library
  part name for placements made before names existed), **Pin numbers**, **Pin names** (beside the
  numbers). All on by
  default; toggling redraws both panes instantly.
- **Shortcuts** — rebind the Select / Wire / Delete / Rotate keys to any single character.

All settings persist across sessions.

## Saving and sharing

- **Auto-save:** the workspace persists to the browser continuously — no manual save needed to
  keep your work.
- **File → Export layout…** downloads the active design as its own layout file, named after it
  (e.g. `Amp-build-layout.json`); other open designs stay in the workspace.
- **File → Import layout…** adds the file's designs as new tabs — nothing open is replaced.
- **File → Export net list…** downloads the active design's net list as text.
- Library persistence is separate: exported library files (or imports) carry your library
  edits; your browser also keeps library changes locally between sessions.

## Keyboard and mouse reference

| Input | Action |
| --- | --- |
| `S` / `W` / `D` / `R` | Select tool / Wire tool / Delete selection / Rotate-flip (defaults; rebindable) |
| `Ctrl/Cmd+Z` | Undo |
| `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+Y` | Redo |
| `Ctrl/Cmd+S` | Board: single-side view |
| `Ctrl/Cmd+B` | Board: both-sides view |
| `Ctrl/Cmd+1` / `Ctrl/Cmd+2` | Board: Top / Bottom tab (single-side view) |
| `Escape` | Cancel placement/wire chain; leave wire mode; close dialogs; restore a mid-drag move |
| `Delete` | Delete the pinned selection |
| Mouse wheel | Zoom (anchored at the cursor) |
| `Shift` + wheel | Rotate pending/dragged component; flip Manhattan bend order while drawing; rotate ghost before placing |
| `Ctrl` + wheel | Step the wire colour palette (wire tool) |
| Right-drag | Pan (synchronized, mirrored between panes) |
| Left-drag on a board's border margin | Move the board (select mode); a drop over another board snaps back |
| Right-click | Via (free corner) while drawing |
| `Ctrl/Cmd`-click | Add to the selection |