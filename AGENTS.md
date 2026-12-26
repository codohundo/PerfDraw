# AGENTS.md — PerfDraw working agreements

This file captures the principles and conventions the project and its AI collaborators
arrived at across many sessions. Where a rule here conflicts with a story or note in
`docs/DesignDoc.md`, the DesignDoc's Guiding Rules win for product behavior; this file
governs how we work. If you are starting a fresh conversation on this project, read this
file and `docs/DesignDoc.md` before touching code.

## Engineering principles (broadly applicable)

These hold on any project, PerfDraw or not:

1. **Keep design and code simple and modular.** Prefer small, self-contained pieces with
   clear responsibilities over clever or tightly coupled ones.
2. **Use as few libraries as practical.** Avoid any library that chains in a large tree of
   dependencies. Fewer dependencies means less to audit, update, and break.
3. **Verify before claiming.** Never state that something works, renders, or was checked
   without a tool confirming it. Type-check and build after every chunk of changes; verify
   UI behavior in a browser when the change is user-visible.
4. **Small verified increments.** Land one coherent feature at a time, verified, before
   moving to the next. Do not run ahead through several features without a checkpoint.
5. **No visual change unless the feature is about appearance.** Behavior or
   hit-testing changes must leave the rendering pixel-identical unless told otherwise.
6. **Reuse established patterns instead of inventing.** Before building an interaction,
   look for one already in the codebase (inline editors, menu patterns, naming schemes)
   and follow it. Consistency is a feature.
7. **Non-destructive by default.** Prefer operations that add rather than replace; ask
   for confirmation only when an act is genuinely destructive.
8. **Saved data is forever.** File formats and persisted state must stay readable by
   future versions. Parse defensively: normalize, validate, drop bad entries with a
   warning — never crash, never let malformed data reach the board.
9. **One computation, one truth.** When two views show the same derived data (a list and
   an export, a preview and a render), compute it once in a shared helper so they can
   never disagree.
10. **Docs are part of the change.** Code and documentation land together, in the same
    commit. A doc that drifts from the code is worse than no doc.

## Workflow & conventions (this project)

### Documentation sync (mandatory, every feature change)

- `docs/DesignDoc.md` is the spec the user reviews. Every feature change updates it in
  the same change: adjust or add the relevant story, flip its `(implemented)` /
  `(not implemented)` tag, and write the `Implemented:` paragraph — the tag says
  *whether*, the paragraph says *how*, including any deviation from the story text.
  If no epic fits, record it as a Future Ideas note.
- `docs/Help.md` is the user guide. Every user-facing feature change updates it too.
- Story tags are the single source of truth for progress: the tag flips in the same
  change as the code, so the doc never claims more (or less) than the code delivers.
- Recorded decisions stay recorded: canonical board colours (Story 3.6) and anything
  else a story declares canonical must be updated in the doc when it changes.

### Commits

- **Commit only when the user says "commit."** Never commit unprompted, even after a
  feature is built and verified.
- One commit per feature (a feature may bundle closely-related fixes; say so in the
  message). If several features share doc files, split the commits so each one's docs
  match what it ships.
- Conventional format: `feat(scope): short subject` plus a body paragraph explaining
  *why* and what changed. Scopes seen so far: `board`, `app`, `workspace`.
- **PowerShell mangles commit messages**: never put double-quote characters inside
  `git commit -m` strings, and keep messages ASCII (use `->`, not arrows; no em dashes).
  Use multiple `-m` flags for subject and body.

### Manual-test checkpoints

- There are **no automated tests** — by decision, not omission. The human verifies by
  using the app.
- Stop at every easily manually-testable chunk of progress and hand it to the user.
  Fix issues or commit on their word. Do not chain multiple epics without a checkpoint.
- Note the distinction: "manual testing only" (no test suites) and "checkpoint at each
  testable chunk" (the human verifies incrementally) are two related rules, not one.

### Build environment (Windows + WSL)

- The repo lives on Windows (`D:\dev\PerfDraw`) but **all builds run in WSL** with
  Node 22 via nvm:
  `wsl bash -lc "source ~/.nvm/nvm.sh && cd /mnt/d/dev/PerfDraw && npm run build"`
  (`npm run build` = `vue-tsc --noEmit && vite build`).
- **Git runs from Windows PowerShell**, not WSL.
- Vite watch uses polling because inotify events do not cross the Windows/WSL boundary.
- Dev server: run detached so it survives the session
  (`setsid nohup npm run dev -- --host > /tmp/perfdraw-dev.log 2>&1 < /dev/null &`).
  If Windows cannot reach localhost:5173 after a long gap, WSL's forwarding is stale —
  `wsl --shutdown`, then restart as above with `--host`.
- Git push is currently blocked (no SSH key accepted by GitHub); commits stay local
  until the user resolves auth. Do not treat push failures as your bug.

### PowerShell hygiene (Windows-side shell)

- No double-quote characters inside `git commit -m` strings — they get mangled into
  path errors (`fatal: Invalid path ...`).
- Keep shell-written text ASCII; PowerShell 5.1 argument encoding mangles some
  Unicode.
- Never pipe inline multi-line Node scripts through pwsh — write a `.mjs` file and run
  it instead.
- Do not round-trip library/design JSON through `ConvertTo-Json` (it destroys compact
  formatting and writes CRLF). For surgical edits use `[System.IO.File]::WriteAllText`
  with LF joins, or the repo's scripts.
- Template refs inside `v-for` arrive as arrays — unwrap (`Array.isArray(el) ? el[0] :
  el`) before calling element methods. This bit the component-list rename editor.

### Tech-stack constraints (PerfDraw)

- Vue 3 + Pinia only, as runtime dependencies. No UI kits, no component libraries, no
  state-machine libraries unless a feature genuinely requires one (Guiding Rule 2).
- The app compiles to plain static files and must stay testable from them: relative
  asset paths only, no absolute-path assumptions, no server-side processing.
- Avoid secure-context-only browser APIs — plain HTTP on a LAN is an insecure context.
  Runtime IDs go through the `uid()` helper (falls back to a `crypto.getRandomValues()`
  v4 UUID because `crypto.randomUUID()` is unavailable there).
- Persistence: localStorage for the workspace and library; JSON file download/upload
  for sharing. The layout format (`perfdraw-layout`, versioned) must remain readable by
  future versions — parse defensively and normalize on load.
- Board rendering is hand-drawn SVG in `BoardSide.vue`; canonical colours live there and
  are recorded in Story 3.6 — change them only as a deliberate, recorded decision.

### Domain invariants (product axioms — full text in the DesignDoc stories)

- **Wires are copper lying on the board**: everything along a wire's path is solderable
  and joinable (mid-span solder rule); a wire may only be drawn on one side at a time;
  deleting wire keeps the remaining copper's net.
- **GUID is library identity** — names may repeat. Malformed library data is rejected
  with a console warning and never reaches the board. Tombstones are never purged; the
  most recent import wins on merge.
- **User-given net names always win** (fallback "Net N"); the net list and the net-list
  export share one computation (`useDesignNets`) so they can never disagree.
- **Labels are annotations, not silkscreen** — they read normally through the board and
  are placed screen-relative; the editor preview and the board resolve placement through
  one shared helper.
- **Far side: visible, inert, pins alive.** The opposite pane's see-through wires and
  package bodies ignore the mouse (Story 8.9); their pins still drag the package.
- **State has classes**: session-only (view mode, undo history) vs persisted (designs,
  library, shortcuts, settings). Designs are independent; closing a tab forgets its
  history. Undo history is snapshot-based, per design, recorded lazily at the first real
  move.
- Board defaults 27×36 pads and auto-expands on off-edge placement; 0.1" pitch is
  hard-wired (configurable pitch/units are Future Ideas, not v1).

### Project map (where things live)

- `src/stores/` — Pinia stores: `workspace` (designs/tabs, import/export), `board`,
  `library`, `ui` (tool, shortcuts, view mode), `history`, `editor`.
- `src/components/BoardSide.vue` — one pane's SVG rendering and pointer handling;
  `BoardWorkspace.vue` — the two panes, zoom/pan, window key handlers.
- `src/model/` — pure data: `layout.ts` (file format + parsing), `wire.ts`, `nets.ts`,
  `component.ts`.
- `src/composables/useDesignNets.ts` — the single net computation shared by list and
  export.
- `public/library/` — bundled library JSON (fetched at startup; relative paths only).
- `docs/DesignDoc.md` — the spec (epics/stories). `docs/Help.md` — user guide.
  `scripts/make-favicon.mjs` — regenerates `public/favicon.ico` (no dependencies).

### Output limits & large writes

Replies and tool calls are capped at roughly 4,096 tokens. A single oversized call is
truncated *before it runs* — the file write never happens and nothing changes. Plan
around the cap:

- **Keep file writes small: about 150 lines or fewer per call.** For longer files,
  write the first part with a plain write, then append the rest with successive edits
  (anchor on the current last lines), and read the tail back when done.
- **Delegate big jobs to subagents.** Anything that would produce a long single
  deliverable — large generated files, multi-file refactors, long reports — belongs in
  a subagent with its own context, which reports back a result instead of streaming it
  through this conversation.
- **After a truncation, check disk before retrying.** The cut-off call usually did not
  execute; list the folder / read the file end to see what actually landed. Never
  redo or start over work that is already complete on disk.