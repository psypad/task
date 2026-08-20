# Streak — Defect & Error Log

Every error, bug, or defect encountered during development, per `claude.md`. Newest first.
Format: Symptom → Root cause → Fix → Verification → Status.

---

## DEF-10 — Newly created goals never appeared in the month-view rail

- **Date:** 2026-07-25 (user-reported from the production build)
- **Symptom:** A goal created in the Goals screen stayed invisible on the home screen; the rail
  kept showing the "Add your first goal" empty state.
- **Root cause:** `GoalsRail.horizon` required `target_date !== null && target_date >= today &&
  target_date <= today+6mo`. A freshly created goal has `target_date = null` (the create row has
  no date input), so it could *never* satisfy the filter — and once the user did set a date via
  the broken picker (DEF-9) they got 2025-07, already a year past, which the `>= today` bound
  also rejected. Two independent ways to be silently hidden.
- **Fix:** The rail now lists every active root goal whose effective target is *not beyond* the
  6-month horizon — undated goals included (no chip), past-due goals included (chip in
  `failure` red, year spelled out, tooltip "Past its target date"), sorted overdue → soonest →
  undated. Only far-future goals are hidden, which is what "next 6 months" was actually for.
  Effective target is now the *soonest* of a goal's own date and its sub-goals' dates
  (previously "own date, else first child with one" — order-dependent).
- **Verification:** preview eval — created an undated goal, it appeared in the rail immediately
  with no chip; set it to `2025-07-15`, it moved to the top of the rail with chip
  "by Jul 2025" in `rgb(248, 81, 73)`; set it to `2028-01-01`, it dropped out of the rail;
  cleared the date, it came back undated.
- **Status:** Fixed.

## DEF-9 — Date pickers unusable in the packaged app (WebKitGTK) — same class as DEF-7

- **Date:** 2026-07-25 (user-reported from the production build)
- **Symptom:** The goal deadline control "does not show properly" — no calendar opens, and the
  control renders as clipped garbage ("07,") overlapping the `by Jul 2025` chip next to it.
- **Root cause:** Same engine gap as DEF-7, one input type over: WebKitGTK implements no
  calendar picker for `<input type="date">`. Aggravated by styling — the goal field was
  `w-5` (20px), so WebKit's fallback text rendering was clipped mid-date. The same native
  input was also used for "Tracking start date" in First-run and Settings, so those were
  equally unusable in the packaged app (never reported because they are set once).
- **Fix:** New `src/components/DateField.tsx` — the date twin of `TimeField`: a plain text
  input that accepts `2026-10-15`, `2026/10/15`, `20261015` and bare `2026-10`, normalizes to
  `YYYY-MM-DD` on blur/Enter, reverts on invalid input (rejects month 13 and 2026-02-30 via a
  real last-day-of-month check), Escape cancels. Props: `month` ("start" | "end") decides how a
  bare month expands — deadlines pass `"end"` so "by Oct 2026" stays on time all month;
  `max` rejects future dates for the tracking start date; `allowEmpty=false` where null is not
  a legal value. All three `<input type="date">` sites now use it, and the redundant
  `by MMM yyyy` chip beside the goal field was removed (the field shows the date itself).
- **Verification:** preview eval — `document.querySelectorAll('input[type=date]').length === 0`;
  `2026-09` → `2026-09-30`, `2026/12/05` → `2026-12-05`, `20261115` → `2026-11-15`;
  `2026-02-30`, `2026-13` and `hello` all reverted to the previous value.
- **Status:** Fixed.
- **Rule carried forward (from DEF-7, now confirmed twice):** no native form-widget UI —
  `date`, `time`, `datetime-local`, `color` — may be introduced without a text fallback,
  because the shipping webview is WebKitGTK, not the Chrome the dev preview runs in.

## DEF-8 — Quick-add dropped committed times (found while verifying DEF-7)

- **Date:** 2026-07-25
- **Symptom:** After swapping in `TimeField`, a task added via Enter in the end-time field was
  created with *no* times even though both fields showed normalized values.
- **Root cause:** `TimeField` calls `onCommit` (a `setState` in QuickAdd) and `onEnter`
  (submit) in the same tick; React state hasn't flushed, so submit read stale empty times.
  Enter in the *start* field also submitted prematurely.
- **Fix:** QuickAdd mirrors committed times into a `useRef` (updated synchronously) that
  submit reads; Enter in the start field now only commits, only the end field submits.
- **Verification:** preview eval — "1130" + "13" produced a task with `11:30–13:00` chip and
  a correctly positioned timeline block.
- **Status:** Fixed.

## DEF-7 — Time pickers unusable in the packaged app (WebKitGTK)

- **Date:** 2026-07-25 (user-reported from the production build)
- **Symptom:** Time-selection dropdowns don't appear in the packaged app, and task blocks
  never show on the timeline; both work in the browser dev preview.
- **Root cause:** Two layers. (1) The packaged app renders in **WebKitGTK**, which does not
  implement the native picker UI for `<input type="time">` (Chrome, where the dev preview
  runs, does) — so end times could not be entered at all. (2) The timeline only rendered
  tasks with *both* start and end times, so a start-only task (all the user could create)
  never appeared.
- **Fix:** Replaced every native time input with `components/TimeField.tsx` — an
  engine-independent mono text field accepting "9" / "930" / "9:30" / "17:30", normalizing
  to `HH:MM` on blur/Enter and reverting invalid input; used in quick-add and the task row
  editor. Timeline now renders start-only tasks as dashed one-hour ghost blocks
  (`20:00–?`). Bonus hardening: `useDayMutation` invalidates on settle, so a
  backend-rejected write (e.g. end ≤ start) visibly reverts instead of silently desyncing.
- **Verification:** preview eval — "930"→"09:30" normalization, full task with solid block,
  start-only task with dashed block, "99" reverts. Parity in WebKitGTK is by construction
  (plain text input, no engine-specific UI). Rebuilt and packaged.
- **Status:** Fixed.

## DEF-6 — Tauri shell: two compile errors on its first-ever build

- **Date:** 2026-07-25
- **Symptom:** With webkit2gtk finally installed (see DEF-1), the first `cargo check -p
  streak-tauri` failed: (1) `error: proc macro panicked … failed to open icon
  src-tauri/icons/icon.png` at `tauri::generate_context!()`; (2) `error[E0106]: missing
  lifetime specifier` on the `lock()` helper returning `MutexGuard<'_, Connection>` from
  `&State<'_, AppState>` (two candidate lifetimes, elision can't pick).
- **Root cause:** (1) Tauri 2 embeds a window icon at compile time and expects
  `icons/icon.png` regardless of the empty `bundle.icon` list — no icons existed because no
  source image was available at authoring time. (2) Genuine elision error in hand-written
  shell code that had never been through a compiler (this was the exact risk logged in DEF-1).
- **Fix:** Generated a 1024px heatmap-motif icon with PIL (`app-icon.png`, dark tile + 2×2
  green-ramp cells), ran `npx tauri icon`, listed the outputs in `tauri.conf.json`
  `bundle.icon`; named the lifetime: `fn lock<'a>(state: &'a State<'_, AppState>) ->
  MutexGuard<'a, Connection>`. Also allowed `clippy::needless_pass_by_value` crate-wide in
  `main.rs` — it fires on all 41 command args, which the `#[tauri::command]` macro requires
  by value (documented false positive, not a fix-around).
- **Verification:** `cargo check -p streak-tauri` clean; clippy 0 warnings; release
  build/bundle run below.
- **Status:** Fixed.

## DEF-5 — Clippy `explicit_counter_loop` in copy_tasks

- **Date:** 2026-07-24
- **Symptom:** `warning: the variable 'next_order' is used as a loop counter` at
  `ops/tasks.rs:145` after adding `copy_tasks`.
- **Root cause:** manually incremented `next_order` inside the insert loop instead of the
  idiomatic `enumerate`.
- **Fix:** `for (i, t) in source.iter().enumerate()` with
  `order = next_order + i64::try_from(i)`.
- **Verification:** `cargo clippy --all-targets` → 0 warnings; 25/25 tests pass.
- **Status:** Fixed.

## DEF-4 — Month grid cells overlapped their tracks (visual mismatch vs design)

- **Date:** 2026-07-24
- **Symptom:** In the browser preview, month-view heatmap cells rendered flush against each
  other (no visible `gap-2` gutters), overflowing their grid columns; worst at narrow widths.
- **Root cause:** `DayCell` combined `aspect-square` with a `grid` container using
  `auto-rows-fr` plus a `min-h-14` floor. Row height was driven by the stretched track, and
  `aspect-square` then forced *width = height*, making cells wider than their column tracks.
- **Fix:** Removed `auto-rows-fr` and `min-h-14`; the grid is now width-driven
  (`max-w-3xl`, 7 columns) and `aspect-square` derives height from column width, so cells
  stay square and inside their tracks at any window size.
- **Verification:** `preview_inspect`/eval — cell measured 103×103 px at 1280×800 with
  correct 8px gutters; screenshot matches design spec §4.1.
- **Status:** Fixed.

## Tooling notes (environment, not app defects)

- `preview_start` reads `.claude/launch.json` from the primary working directory
  (`~/DEV/Claude`), not the project dir — the `streak-web` entry lives there.
- A `preview_click` on a day cell was swallowed once while Vite HMR remounted the tree
  (state reset to month view). Re-running the click after HMR settled worked; not an app bug.
- Preview screenshots render capture-scaled; verified real geometry/colors with
  `preview_eval`/`preview_inspect` instead per tool guidance.
- `preview_screenshot` timed out twice on 2026-07-25 while the renderer stayed responsive
  (eval fine, no console errors) — capture-side flake; verification done via eval instead.

## DEF-3 — Clippy: lint group priority conflict in workspace Cargo.toml

- **Date:** 2026-07-24
- **Symptom:** `warning: lint group 'all' has the same priority (0) as a lint` (and same for
  `pedantic`) after adding per-lint `allow` overrides.
- **Root cause:** Cargo lint tables need groups at lower priority than individual lints, or the
  override order is unspecified.
- **Fix:** `all = { level = "warn", priority = -1 }`, same for `pedantic`.
- **Verification:** `cargo clippy --all-targets` → 0 warnings.
- **Status:** Fixed.

## DEF-2 — E0658: `#[allow]` attributes on tail expressions don't compile

- **Date:** 2026-07-24
- **Symptom:** `error[E0658]: attributes on expressions are experimental` at
  `heatmap.rs:86` (`#[allow(clippy::cast_…)]` directly on the final cast expression of
  `month_completion_pct`); plus `warning: unused import: Datelike` in `ops/calendar.rs`.
- **Root cause:** Attributes on *expressions* (as opposed to statements/items) are still
  feature-gated in stable Rust; the allow annotations were placed on tail expressions. The
  `Datelike` import became unused after `month_completion_pct` moved to `heatmap.rs`.
- **Fix:** Moved the `#[allow]`s to the enclosing function items; removed the stale import.
- **Verification:** `cargo test` compiles; all 24 tests pass.
- **Status:** Fixed.

## DEF-1 — Tauri shell cannot be compiled in the build environment

- **Date:** 2026-07-24
- **Symptom:** `pkg-config --modversion webkit2gtk-4.1` → "Package webkit2gtk-4.1 was not found";
  same for `gtk+-3.0`. Any `cargo build` of a crate depending on `tauri` 2.x would fail at the
  `webkit2gtk-sys`/`gdk-sys` build scripts.
- **Root cause:** Linux Tauri builds link WebKitGTK/GTK3 at compile time; the dev packages
  (`libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`) are
  not installed. Install attempt failed: `sudo -n apt-get install …` → `sudo: a password is
  required` (no interactive sudo in this environment).
- **Fix applied:** Architectural workaround, not a code fix — workspace split so all logic lives
  in `streak-core` (tested headless); `src-tauri` excluded from `default-members` (AD-1 in
  documentation.md). UI verified via browser mock backend (AD-2).
- **Verification:** `cargo test` at workspace root runs without touching tauri deps.
- **To finish on a real machine:** `sudo apt install libwebkit2gtk-4.1-dev build-essential curl
  wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`, then
  `npm run tauri dev`.
- **Resolution (2026-07-25):** User installed the system libraries (webkit2gtk 2.52.3 now
  present). First shell compile surfaced two errors — logged and fixed as DEF-6.
  Full `npm run tauri build` verified clean: 13 MB release binary + .deb/.rpm/AppImage
  bundles under `target/release/bundle/`.
- **Status:** Resolved.
