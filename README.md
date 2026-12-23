# PerfDraw

> **DISCLAIMER: 100% AI SLOP, NO SUPPORT, NO LIABILITY IMPLIED OR OFFERED.**

PerfDraw is a browser-based design tool for perfboard (universal PCB) prototyping: place
components on a 0.1"-pitch pad grid, draw point-to-point wires between them on either side of
the board, and let the net list track every electrical connection for you. It ships with a
component library and a built-in component editor for drawing your own parts.

![status](https://img.shields.io/badge/status-work_in_progress-yellow)

## Design intent

PerfDraw is deliberately small and boring where it counts:

- **Fully static.** The whole app is a single-page application that compiles to static files.
  There is no server logic, no database, no accounts, and **no API calls of any kind** — the
  only network traffic is fetching the bundled component-library JSON files from the same
  origin.
- **Local-first.** All designs, library edits and settings live in the browser's localStorage
  and auto-persist as you work. Sharing a design or a library is done through JSON file
  export/import — nothing leaves your machine unless you move a file.
- **Low library count.** Two runtime dependencies, that's it: [Vue 3](https://vuejs.org/) and
  [Pinia](https://pinia.vuejs.org/). Everything else (Vite, TypeScript) is build tooling that
  never ships to the browser. No UI kit, no state machine library, no charting library — the
  board is plain SVG drawn by hand.
- **Deploys anywhere.** Asset paths are relative, so the built `dist/` folder can be served
  from any static host — an nginx container, GitHub Pages, a USB stick — including plain HTTP
  on a LAN. The app avoids secure-context-only browser APIs, so it behaves identically on
  `localhost`, `http://` and `https://`.
- **Copyleft.** Free software under the GNU GPL v3 — see [docs/LICENSE.md](docs/LICENSE.md).

## Features

PerfDraw covers the full point-to-point workflow:

- Dual-side perfboard view (top/bottom) with automatic mirror view and see-through footprints
- Component library with menus, import/export, deletion (tombstones), and a built-in component
  editor (pins, outline, part name/number/source, categories, ref prefixes)
- Drag-and-place with grid snapping, mid-air rotation, reference designators (U0, R1, …) and
  per-instance names
- Point-to-point and Manhattan wire routing, four sizes, a multi-colour palette, free corners
  (vias) and automatic connection pins at soldered joints
- Live net tracking, net naming, a filterable net list and net-list text export
- Selection, hover highlighting, multi-select, delete, and full undo/redo
- Configurable keyboard shortcuts, zoom/pan, board resizing and trimming
- Label toggles for every on-board label (designators, part names, pin numbers, pin names)

See [docs/Help.md](docs/Help.md) for the full feature-by-feature guide.

## Setup

### Development

Requires Node.js 20+.

```bash
npm install
npm run dev        # Vite dev server with hot reload
```

### Production build

```bash
npm run build      # type-checks, then writes static files to dist/
npm run preview    # serve the build locally to verify
```

Serve `dist/` from any static file server — no environment variables, no server config.

### Docker

The repo includes a two-stage `Dockerfile` (Node builds, nginx serves) and a `Makefile`:

```bash
make build         # docker build -t perfdraw .
make run           # build, then run on http://localhost:5173
make stop          # tear the container down
```

Or by hand:

```bash
docker build -t perfdraw .
docker run -d --name perfdraw -p 5173:80 perfdraw
```

## Documentation

| Document | What it is |
| --- | --- |
| [docs/Help.md](docs/Help.md) | User guide — every feature and how to use it |
| [docs/DesignDoc.md](docs/DesignDoc.md) | The spec: epics, stories, and technical notes |
| [docs/LICENSE.md](docs/LICENSE.md) | GNU General Public License v3 (copyleft) |

## License

PerfDraw is free software: you can redistribute it and/or modify it under the terms of the GNU
General Public License as published by the Free Software Foundation, either version 3 of the
License. See [docs/LICENSE.md](docs/LICENSE.md) for the full text.