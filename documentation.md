# Streak — Development Documentation

Living change log + reasoning record, per `claude.md`. Reverse-chronological. Companion file: [defects.md](defects.md).

Source-of-truth specs: `streak-technical-spec.md` (stack, schema, IPC, milestones) and
`Streak_ Habit tracker prototype/uploads/streak-design-spec.md` (screens, colors, interactions).

---

## Design system (established 2026-07-24)

Tokens are copied verbatim from design spec §2.2 — heatmap colors are **data semantics, never restyled**:

- Surfaces: `bg #0D1117`, `surface #161B22`, `surface-raised #1C2128`, `border #30363D`
- Text: `primary #E6EDF3`, `secondary #8B949E`, `disabled #484F58`
- Heatmap ramp: `heat-1 #0E4429`, `heat-2 #006D32`, `heat-3 #26A641`, `heat-4 #39D353`,
  `heat-grey #3D444D`, `heat-red #8E1519`
- `accent #388BFD`; journal accents: success `#3FB950`, failure `#F85149`, warning `#D29922`, todo `#388BFD`
- Type: JetBrains Mono for numerals/data, Inter for UI/prose. 4pt spacing grid, 6px radius on
  heatmap cells, 10px on cards. Today = 2px `#E6EDF3` ring, never red/green.
- Motion: 150–200ms ease-out only; zoom continuum is the signature transition; respect
  `prefers-reduced-motion`.

## Architectural decisions

### AD-1 (2026-07-24): Workspace split — `streak-core` + thin `src-tauri`

**Problem:** Tauri on Linux needs `webkit2gtk-4.1`/`gtk3` dev libraries at *compile* time (via
`wry`/pkg-config). They are absent in the build environment and cannot be installed (no sudo) —
see DEF-1. A single `src-tauri` crate per spec §7 would make `cargo test` impossible here.

**Approach:** Cargo workspace at `streak/`:

- `crates/streak-core` — **all** business logic: config, DB open/pragmas/migrations, models,
  heatmap/streak math, and every operation behind the IPC surface, written as pure functions over
  `&rusqlite::Connection`. Fully unit/integration tested with `cargo test`.
- `src-tauri` — thin `#[tauri::command]` wrappers delegating 1:1 to `streak-core`, plus
  `AppState { Mutex<Connection> }` and window config. Excluded from workspace
  `default-members`, so `cargo test`/`cargo build` at the root never touches webkit.

**Trade-off:** one more crate than spec §7 shows; in exchange the entire backend is testable
headless, and the IPC layer stays honest (commands can't grow logic). Rejected alternative:
feature-gating tauri inside one crate — messier, and `cargo test` would still build the tauri dep
by default.

### AD-2 (2026-07-24): Browser mock backend for UI development

`src/lib/api.ts` routes every call through `invoke` when running inside Tauri
(`window.__TAURI_INTERNALS__` present) and through an in-memory TypeScript mock otherwise. The
mock mirrors the Rust semantics (same `DayLevel` rules, streak walk, carryover). This lets the
full React UI run and be verified in a plain Vite dev server in this environment, where the Tauri
shell cannot be compiled (DEF-1). The mock is dev-only scaffolding; the Rust implementations in
`streak-core` remain the source of truth and are covered by `cargo test`.

### AD-3 (2026-07-24): Hand-rolled migrations via `PRAGMA user_version`

Spec §1 allows either `rusqlite_migration` or hand-rolled `user_version` + embedded SQL. Chose
hand-rolled: one dependency fewer, the mechanism is ~20 lines, and migrations are plain `.sql`
files embedded with `include_str!` — trivially auditable.

---

## Change log

### 2026-08-16 — Fedora 44 build (RPM package)

- **What:** rebuilt and re-verified the whole stack on Fedora Linux 44 Workstation and
  packaged it as an RPM. No source changes — this entry records the build environment and
  the Fedora-specific packaging facts, and the README gained a `dnf` prerequisite list
  alongside the existing `apt` one.
- **Toolchain present:** rustc/cargo 1.96.1, node v22.23.1 / npm 10.9.8, webkit2gtk-4.1
  2.52.5, javascriptcoregtk-4.1 2.52.5, gtk+-3.0 3.24.52, libsoup-3.0 3.6.6, openssl 3.5.7.
- **Reasoning — `--bundles rpm` instead of `targets: "all"`:** on Fedora the `.deb` is dead
  weight and the AppImage step downloads `linuxdeploy` at build time; the RPM is the native
  artifact. Tauri's RPM bundler is pure Rust, so it works even though `rpm-build`
  (`rpmbuild`) is **not** installed on this machine. `tauri.conf.json` still says
  `"targets": "all"` — the flag is a per-invocation override, so `.deb`/AppImage remain one
  command away (`npm run tauri build -- --bundles deb,appimage`).
- **Reasoning — packages the apt list names that Fedora does not need:** `pkg-config` finds
  no `ayatana-appindicator3-0.1`, `librsvg-2.0`, or `xdo` here and the build is unaffected —
  the app has no tray icon (appindicator), ships pre-rasterized PNG icons (librsvg), and
  never simulates input (libxdo). Only webkit2gtk4.1-devel + gtk3-devel are load-bearing.
- **RPM metadata (`rpm -qp`):** `Requires` is soname-based —
  `libwebkit2gtk-4.1.so.0()(64bit)`, `libgtk-3.so.0()(64bit)` — which dnf resolves to
  `webkit2gtk4.1` and `gtk3`, so the package installs on a stock Fedora without hand-holding.
  Payload: `/usr/bin/streak`, `/usr/share/applications/Streak.desktop`, hicolor icons at
  32/128/256@2/512. Unsigned (no `Signature`), so installing it locally needs
  `sudo dnf install ./Streak-0.1.0-1.x86_64.rpm`.
- **Quality gates:** `cargo test` 25/25 (14 unit + 11 integration); `tsc -b` clean;
  `vite build` ok (270 kB js / 81 kB gzip); release compile 1m47s → `target/release/streak`
  13 MB; `Streak-0.1.0-1.x86_64.rpm` 4.8 MB; `cargo clippy --workspace --all-targets`
  (i.e. including `src-tauri`, not just the default member) 0 warnings.
- **Runtime smoke test:** launched the release binary with `XDG_CONFIG_HOME` pointed at a
  scratch dir — deliberately, so a verification run would not seed the real
  `~/.config/dev.psypad.streak` — and it stayed up until killed at 12s with a clean stderr.
  It created `config.json` + `streak.db` at `user_version = 1` with the `days`/`tasks`/
  `goals`/`settings` tables and **no `-wal`/`-shm` sidecars**, confirming the rollback-journal
  choice (spec §1) survives into the packaged build. `ldd` on the binary resolves every
  library. No new defects.

### 2026-07-25 — Fix: goal deadlines (engine-independent) + goals visible on the home rail

Two user-reported production bugs from one screenshot: a created goal never showed on the home
screen, and the deadline control was unusable. They compounded each other — see DEF-9, DEF-10.

- **`DateField` (new, `src/components/DateField.tsx`)** — replaces every `<input type="date">`
  in the app (goal deadline, First-run and Settings tracking-start-date). **Reasoning:** this is
  DEF-7 repeating for a second input type; WebKitGTK ships no calendar picker, so the fix is
  the same shape as `TimeField` — a plain text field with a forgiving parser and
  revert-on-invalid, which is also faster to type than a picker. Accepts `2026-10-15`,
  `2026/10/15`, `20261015`, and bare `2026-10`.
- **Reasoning — the `month` prop (`"start" | "end"`):** a bare `YYYY-MM` is ambiguous, and the
  two call sites want opposite ends of it. A *deadline* of "2026-10" means the goal is still on
  time on Oct 31, so goals pass `"end"`; a *tracking start* of "2026-10" means Oct 1. Making
  this an explicit prop rather than picking one default keeps both call sites honest.
- **Reasoning — validity check:** `new Date(y, m, 0).getDate()` gives the real last day of the
  month, so `2026-02-30` is rejected rather than silently rolling into March, which is what
  `new Date("2026-02-30")` would do.
- **Rail filter (design spec §4.1/§4.4 deviation, agreed with the user):** "next 6 months" was
  implemented as a hard window that a goal had to be *inside* — so undated and past-due goals
  were invisible on the home screen with no indication they existed. The rail now hides only
  goals whose target is *beyond* the horizon; undated goals show with no chip, past-due goals
  show with the chip in `failure` red. Sort: overdue → soonest → undated.
- **Verification (preview evals):** date normalization and rejection cases; goal created →
  visible in rail immediately; date set past → red chip at top of rail; date set to 2028 →
  hidden; date cleared → visible again. `cargo test` 11/11, `cargo clippy --all-targets` clean
  (Rust untouched), `tsc -b` clean.

### 2026-07-25 — Chronological task list + editable task titles

- **Task ordering (user request):** the Day-view list now displays timed tasks in clock
  order — matching the timeline column — with untimed tasks after them in hand-dragged
  order. **Reasoning:** sorting is done in the view (`useMemo` over `start_time`, then
  `sort_order`); the stored `sort_order` remains the single source of truth for the DB and
  JSON export, so the backend, mock, and Rust tests are untouched. Drag-to-reorder is now
  enabled only on untimed tasks (dragging a clock-ordered task was meaningless and would
  visually snap back); the drag handle hides on timed rows.
- **Title editing (user request):** the task row's expand panel (chevron) now has a title
  input above the description — saves on blur/Enter, reverts if emptied. Uses the existing
  `update_task` path; the title commit passes the panel's *local* description draft so an
  unsaved description edit isn't clobbered.
- **Verification (preview evals):** added tasks out of order (15:00, untimed, 07:00) →
  rendered chronologically with untimed last; renamed a task via the panel → row updated.
  `tsc -b` clean. App rebuilt and repackaged.

### 2026-07-25 — Fix: engine-independent time entry (WebKitGTK) + timeline ghosts

- User-reported production bug (DEF-7): WebKitGTK — the packaged app's webview — has no
  picker UI for `<input type="time">`, so end times couldn't be entered and the timeline
  stayed empty. Chrome (dev preview) masked it.
- New `components/TimeField.tsx`: plain mono text field, accepts "9" / "930" / "9:30" /
  "17:30", normalizes to `HH:MM` on blur/Enter, reverts invalid input. Replaces every
  native time input (quick-add + task-row editor). **Reasoning:** normalization mirrors
  backend `validate_time` (incl. the `24:00` end-of-day marker); a text field also fits the
  terminal-mono design language better than the native picker ever did.
- Timeline: tasks with only a start time now render as dashed one-hour ghost blocks
  ("20:00–?") instead of being invisible.
- `useDayMutation` invalidates on settle (not success) so backend-rejected writes visibly
  revert. Fixed a same-tick stale-state bug the swap introduced in quick-add (DEF-8).
- Verified via preview evals; `tsc -b` clean; app rebuilt and repackaged (see below).

### 2026-07-25 — Packaged release build (with copy-tasks included)

- `npm run tauri build` from a clean run: tsc + Vite production build, release compile of
  `streak-core` + `streak-tauri` (20s incremental — dependency cache from the user's first
  build), bundled to `target/release/`:
  - `streak` binary (13 MB), `Streak_0.1.0_amd64.deb` (4.6 MB),
    `Streak-0.1.0-1.x86_64.rpm` (4.6 MB), `Streak_0.1.0_amd64.AppImage` (77 MB, portable).
- This is the first packaged build containing the `copy_tasks` command end-to-end.
- Known-minor (logged, not fixed): Vite notes `lib/mock.ts` is both statically imported
  (for `exportString`/`importString` in `api.ts`) and dynamically imported, so the dev-only
  mock ships inside the production JS bundle. Cost is a few KB in a local desktop app;
  worth splitting only if the bundle ever matters.

### 2026-07-25 — Feature: copy a day's tasks to another day

- **What:** new `copy_tasks(from, to)` across the whole stack — `ops::tasks::copy_tasks` in
  streak-core, `copy_tasks` Tauri command, mock mirror, `api.copyTasks`, and two Day-view
  entry points: a quiet "⧉ yesterday" button in the TASKS header and a "⧉ Copy yesterday's
  tasks" action in the empty-day state. Both copy from the previous day into the viewed day
  (works on future days for planning ahead).
- **Reasoning / semantics:** this is the lightweight version of the spec §9 "day templates"
  stretch goal (the user's checklist repeats daily). Copies title, description, and time
  slots; state resets to `pending`; copies are **appended after** the target day's existing
  tasks (sort_order continues); **cancelled tasks are skipped** — they were explicitly
  discarded, so they are not part of the checklist being carried forward. Same-day copy is
  rejected; an empty/absent source day is a no-op returning an empty list. Multi-row insert
  runs in one transaction.
- **Verification:** new integration test `copy_tasks_carries_checklist_forward` (skips
  cancelled, preserves times/descriptions, appends ordering, leaves source untouched,
  rejects same-day) — 25/25 tests green, clippy 0 warnings (one `explicit_counter_loop`
  fixed via `enumerate`, see defects.md DEF-5), `tsc -b` clean. Preview-verified: opened
  tomorrow (Day 63, empty), clicked the empty-state copy button → 4 pending tasks appeared
  with time slots intact and the cancelled task skipped; timeline renders the copied
  blocks; journal stays locked and Complete Day stays disabled on the future day.

### 2026-07-25 — First desktop build & packaging

- User installed the Linux GUI toolchain (`webkit2gtk` 2.52.3 et al.) — DEF-1 resolved; the
  Tauri shell compiled for the first time. Two compile errors surfaced and fixed (DEF-5):
  named lifetime on the `lock()` mutex helper, and required window icons.
- **App icon:** no source artwork existed, so `app-icon.png` (1024²) is generated with PIL —
  dark `#0D1117` rounded tile with a 2×2 grid of the four heatmap greens (the app's identity
  *is* the heatmap). `npx tauri icon` derived all platform sizes into `src-tauri/icons/`;
  `bundle.icon` in `tauri.conf.json` lists them.
- Allowed `clippy::needless_pass_by_value` crate-wide in the shell (fires on all
  `#[tauri::command]` args, which the macro requires by value) — shell is clippy-clean.
- Release build + bundling via `npm run tauri build` (results below in this entry).

### 2026-07-24 — Frontend complete + verified in browser preview

- **Foundation:** design tokens as Tailwind v4 `@theme` variables (verbatim hexes from
  design spec §2.2), Inter Variable + JetBrains Mono Variable via fontsource,
  `color-scheme: dark` so native date/time pickers match. `lib/types.ts` mirrors
  `models.rs`; `lib/heatmap.ts` is a line-for-line TS port of `heatmap.rs` (powers the
  mock and the Day view's live color swatch); `lib/api.ts` routes through Tauri `invoke`
  or the localStorage-backed mock (AD-2, seeded with ~61 days of demo history; `?fresh`
  resets to first-run).
- **Views:** Month (7-col heatmap grid, today ring, hover fractions, 40% spill days,
  wheel paging, goals rail + stats + pinned note), Day (carryover banner, quick-add,
  three-state task rows with drag reorder + inline edit, 06–24 timeline column, 2×2
  journal cards with 800ms-debounce autosave, sticky Complete Day bar with live swatch
  sweep, retroactive-complete banner, future-day lockout), Year (multi-year scroll,
  mini-month color fields, lands on the cursor year), Goals overlay (one-level tree,
  progress from sub-goal completion, target chips, inline add/edit/status), Settings
  overlay (start date, week start, data file info, JSON export/import) and the quiet
  first-run card. Keyboard map per design §7; zoom transitions with
  `prefers-reduced-motion` crossfade fallback.
- **Deliberate v1 simplifications vs design spec** (all backend-supported, UI later):
  timeline blocks are read-only (no drag-to-resize — spec marks it M4 polish); goal
  reorder/re-nest has backend commands (`reorder_goals`, `move_goal`) but no drag UI yet;
  the shared-element zoom is approximated with a scale-from-center transition rather than
  a true FLIP animation from the clicked cell.
- **Verification (browser preview, mock backend):** month grid geometry + exact token
  colors confirmed via computed styles (cell 103×103, heat-4 `#39D353`); full daily loop
  exercised — add task, toggle states (counter correctly excludes cancelled), Complete
  Day → footer flips to "Completed 20:48 · Reopen" → month cell recolors live to heat-3
  `#26A641` for 3/5; journal autosave persists after debounce; Esc/G/T keyboard nav;
  goals sub-goal toggle drives progress bar to 100%; first-run flow: pre-start days
  neutral `#161B22`, post-start missed days red `#8E1519`, today ringed and never red.
  Defects found and fixed during verification: DEF-4.
- **Quality gates:** `tsc -b` clean, `vite build` ok (267 kB js / 80 kB gzip),
  `cargo test` 24/24, clippy 0 warnings. Added `README.md` in `streak/` with dev,
  Tauri-build, and git-sync instructions.

### 2026-07-24 — Backend complete (`crates/streak-core` + `src-tauri`)

- **`streak-core`** implements the entire tech-spec §5 IPC surface as functions over
  `&Connection` + explicit `today`/`now` (tests control the clock):
  - `db.rs` — open with `journal_mode=DELETE` + `foreign_keys=ON` (git-portable single file,
    spec §1), hand-rolled `user_version` migrations (AD-3), `0001_init.sql` verbatim from §3.
  - `heatmap.rs` — `day_level()` verbatim from §4; `streaks()` (current anchored at today or
    yesterday; best = longest run ≥ start); `month_completion_pct()` = completed ÷ *elapsed*
    days of the current month window; `day_counter()` 1-based ("2026-05-24 start → Jul 24 is
    Day 62", matching the user's hand numbering).
  - `ops/` — day (lazy day rows via upsert, carryover from previous day's `todo_note`,
    `complete_day` rejects future dates, retroactive completion allowed), tasks (validated
    `HH:MM` labels, `24:00` allowed as end-of-day, end > start, reorder in a transaction),
    calendar (range summaries include row-less dates), goals (one-level tree enforced on
    create *and* move; FK cascade delete), settings (whitelisted keys, validated values),
    export (deterministic ordering → byte-identical export→import→export, DEF-tested).
  - **Reasoning — clock as parameter:** every op takes `today`/`now` explicitly rather than
    calling `Local::now()` internally. The shell passes real time; tests pass fixed dates.
    This is what makes the heatmap rules exhaustively table-testable.
  - **Reasoning — `unchecked_transaction`:** ops take `&Connection` (shared from a
    `Mutex<Connection>`), so multi-statement ops (reorder, import) use
    `unchecked_transaction()` instead of `transaction()` (which needs `&mut`). Safe here:
    single-threaded access is guaranteed by the shell's mutex.
- **`src-tauri`** — thin shell: 24 `#[tauri::command]` wrappers (all
  `rename_all = "snake_case"` so the JS arg names match the browser mock 1:1),
  `AppState { Mutex<Connection>, config_dir }`, `set_db_path` swaps the connection in place
  while holding the lock (copy → open new → replace → save config). Window 1440×900,
  min 1024×700, `#0D1117` background per design spec.
- **Quality gates:** `cargo test` 24/24 green (14 unit + 10 integration); `cargo clippy
  --all-targets` 0 warnings (pedantic on; doc-pedantry lints explicitly allowed — see
  workspace Cargo.toml comment). Errors hit on the way: DEF-2, DEF-3.

### 2026-07-24 — Project scaffolded

- Created `streak/` workspace: `crates/streak-core` (Rust logic), `src-tauri` (shell),
  Vite + React 18 + TypeScript + Tailwind frontend in `src/`.
- Created this file and `defects.md` per `claude.md` mandatory logging.
- Rust: edition 2024, `rust-version 1.85`, clippy `all`+`pedantic` warn lints (house style from
  rust-router guidelines).
