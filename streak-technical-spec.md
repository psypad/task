# Streak — Technical Specification

> Companion to `streak-design-spec.md` (screens, colors, interactions live there). This document defines the stack, data model, IPC surface, and build plan. Target: a local-first, single-user desktop app whose entire state lives in **one SQLite file** that can be moved between machines via a self-hosted Gitea repo.

---

## 1. Stack

| Layer | Choice | Rationale |
|---|---|---|
| Shell | **Tauri 2.x** (latest stable) | Small binaries, Rust backend, cross-platform (user runs Windows + Linux) |
| Backend | **Rust** (stable toolchain) | All business logic — DB, heatmap computation, day/streak math — lives here. Frontend stays thin |
| Frontend | **React 18 + TypeScript + Vite + Tailwind CSS** | Claude Design outputs map directly onto React/Tailwind, so the generated UI can be dropped in with minimal translation. (A pure-Rust Leptos frontend is possible but forfeits that pipeline — not recommended for v1) |
| Database | **SQLite via `rusqlite`** (`bundled` feature) | Embedded, zero-install, single file, trivially portable |
| Dates | `chrono` | Naive local dates only (see §6) |
| Errors | `thiserror` in the backend, serialized to strings over IPC | |
| Migrations | `rusqlite_migration` (or hand-rolled `user_version` + embedded SQL) | |
| Frontend data | `@tanstack/react-query` over typed `invoke` wrappers | Cache-by-date keys map cleanly to views |
| Frontend dates | `date-fns` | |

### SQLite configuration — important for git portability

- `PRAGMA journal_mode = DELETE` (the default rollback journal), **not WAL**. WAL leaves `-wal`/`-shm` sidecar files; with rollback journaling the repo only ever sees one clean `streak.db`. Write volume here is trivial, so WAL's performance is irrelevant.
- `PRAGMA foreign_keys = ON` on every connection.
- Single connection wrapped in `Mutex<Connection>` as Tauri managed state. No pool needed for one user.

```rust
pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
}
```

---

## 2. Data location & Gitea sync

Chicken-and-egg: the DB path can't live in the DB. A tiny JSON config in the OS app-config dir points at it:

```
<app_config_dir>/config.json      // e.g. ~/.config/streak/config.json
{ "db_path": "/home/user/repos/streak-data/streak.db" }
```

- **Default** `db_path`: `<app_data_dir>/streak.db`. Settings screen exposes "Data file location" with a folder picker; changing it moves/copies the file.
- **Intended workflow:** user clones their Gitea repo, points `db_path` inside it, and syncs with plain `git add streak.db && git commit && git push` / `git pull`. Document this in the README.
- **Diffable snapshot (v1):** a `export_json(path)` command dumps the entire DB (days, tasks, goals, settings) as pretty-printed, stably-ordered JSON via `serde`. Committing `streak.json` next to `streak.db` gives human-readable diffs and a disaster-recovery source (`import_json` restores). Order keys and rows deterministically (by date / id) so diffs are minimal.
- **Conflict story:** the DB is a binary blob → last-writer-wins. Acceptable for one human on one machine at a time; the JSON export is the safety net. A built-in "Sync" button that shells out to `git` is a stretch goal (§9), not v1.
- On app exit, ensure the connection is cleanly closed so the file is committed in a consistent state.

---

## 3. Schema

`migrations/0001_init.sql`:

```sql
CREATE TABLE days (
    date          TEXT PRIMARY KEY,            -- 'YYYY-MM-DD', local
    completed     INTEGER NOT NULL DEFAULT 0,  -- Complete Day pressed
    completed_at  TEXT,                        -- 'YYYY-MM-DD HH:MM:SS' local, NULL if not completed
    success_note  TEXT NOT NULL DEFAULT '',
    failure_note  TEXT NOT NULL DEFAULT '',
    warning_note  TEXT NOT NULL DEFAULT '',
    todo_note     TEXT NOT NULL DEFAULT ''     -- shown read-only on the NEXT day as carryover
);

CREATE TABLE tasks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    day_date    TEXT NOT NULL REFERENCES days(date) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_time  TEXT,                          -- 'HH:MM' or NULL (untimed tasks allowed)
    end_time    TEXT,                          -- 'HH:MM' or NULL
    state       TEXT NOT NULL DEFAULT 'pending'
                CHECK (state IN ('pending','done','cancelled')),
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_tasks_day ON tasks(day_date);

CREATE TABLE goals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id   INTEGER REFERENCES goals(id) ON DELETE CASCADE,  -- one level of nesting is enough
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    target_date TEXT,                          -- 'YYYY-MM-DD' or NULL
    status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','done','dropped')),
    sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,                    -- 'tracking_start_date', 'week_start', 'pinned_note'
    value TEXT NOT NULL
);
```

Conventions:

- **Lazy day rows.** Reading a day that has no row returns an empty virtual day; the row is created on first write (`INSERT ... ON CONFLICT(date) DO UPDATE`). The heatmap does **not** require rows to exist — a past date with no row and no completion is simply "missed".
- Journal notes are columns, not a table: exactly one of each per day, matching the four fixed cards.
- `tracking_start_date` anchors both the neutral-history cutoff and the "Day N" counter (`N = date − start + 1`).

---

## 4. Heatmap & streak logic (Rust, unit-tested)

```rust
#[derive(Serialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum DayLevel {
    PreTracking,  // before tracking_start_date → neutral
    Future,       // after today → dimmed, no fill
    TodayOpen,    // today, not completed → ring only, never red
    Missed,       // past, completed == false → red
    Grey,         // completed, zero done (or zero countable tasks)
    Green1, Green2, Green3, Green4,
}

pub fn day_level(date: NaiveDate, today: NaiveDate, start: NaiveDate,
                 completed: bool, done: u32, pending: u32) -> DayLevel {
    if date < start { return DayLevel::PreTracking; }
    if date > today { return DayLevel::Future; }
    if !completed {
        return if date == today { DayLevel::TodayOpen } else { DayLevel::Missed };
    }
    let countable = done + pending;            // cancelled excluded by caller
    if countable == 0 || done == 0 { return DayLevel::Grey; }
    match done as f32 / countable as f32 {
        r if r <= 0.25 => DayLevel::Green1,
        r if r <= 0.50 => DayLevel::Green2,
        r if r <= 0.75 => DayLevel::Green3,
        _              => DayLevel::Green4,
    }
}
```

- **Cancelled tasks are excluded from the ratio denominator** (cancelling 4 of 10 and finishing 6 ⇒ 6/6 ⇒ Green4).
- Levels are always **computed live** from current data — `completed` is just a flag, never a snapshot. Editing a past day retroactively changes its color.
- **Current streak:** count consecutive `completed` days walking backward from today (today counts if completed, otherwise start from yesterday). **Best streak:** max run over all days ≥ `tracking_start_date`. Both computed in Rust with one ordered query.

---

## 5. IPC surface (Tauri commands)

All commands return `Result<T, AppError>` where `AppError` implements `Serialize` (message string). DTOs in `models.rs`, mirrored as TS types in `src/lib/types.ts`.

```rust
// ---- calendar ----
get_month(year: i32, month: u32) -> Vec<DaySummary>
// DaySummary { date, level: DayLevel, done: u32, pending: u32,
//              cancelled: u32, completed: bool }
// Includes rows for dates with no DB record. Frontend caches per month.

get_year(year: i32) -> Vec<DaySummary>          // 365/366 entries, powers year view

get_stats() -> Stats
// Stats { current_streak, best_streak, month_completion_pct, day_counter }

// ---- day ----
get_day(date: NaiveDate) -> DayDetail
// DayDetail { date, day_number: i64, completed, completed_at,
//             success_note, failure_note, warning_note, todo_note,
//             carryover_todo: String,      // previous day's todo_note (read-only)
//             tasks: Vec<Task>, level: DayLevel }

complete_day(date) / reopen_day(date)
// complete_day rejects future dates; sets completed_at = now.

update_journal(date, field: JournalField, text: String)
// JournalField = Success | Failure | Warning | Todo. Debounce ~800ms client-side.

// ---- tasks ----
create_task(date, title, description, start_time: Option, end_time: Option) -> Task
update_task(id, title, description, start_time, end_time)
set_task_state(id, state: TaskState)            // pending | done | cancelled
reorder_tasks(date, ordered_ids: Vec<i64>)
delete_task(id)

// ---- goals ----
list_goals() -> Vec<Goal>                       // Goal { ..., children: Vec<Goal> }, tree, ordered
create_goal(parent_id: Option<i64>, title, description, target_date: Option)
update_goal(id, ...) / set_goal_status(id, status) / reorder_goals(...) / delete_goal(id)
// "Next 6 months" = frontend filter: target_date within [today, today + 6 months]

// ---- settings & data ----
get_settings() -> Settings                      // start date, week_start, pinned_note, db_path
set_setting(key, value)
set_db_path(new_path, move_file: bool)          // updates config.json, reopens connection
export_json(path) / import_json(path)
```

Validation lives in Rust: `end_time > start_time` when both set, dates parse as `%Y-%m-%d`, `complete_day` never accepts a future date.

---

## 6. Dates & time

- All dates are **naive local** (`NaiveDate`, stored `'YYYY-MM-DD'`); times are `'HH:MM'` strings. No timezones anywhere — a "day" is whatever the machine's local calendar says. `today = chrono::Local::now().date_naive()`.
- Date-only storage sidesteps DST entirely. If the user crosses timezones between machines, the local-date semantics are still what a paper journal would do — accepted.
- Task time slots are labels for planning, not scheduled events; overlaps are allowed and un-validated beyond `end > start`.

---

## 7. Project structure

```
streak/
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── migrations/0001_init.sql
│   └── src/
│       ├── main.rs            // builder, .manage(AppState), generate_handler![...]
│       ├── error.rs           // AppError (thiserror) + Serialize impl
│       ├── config.rs          // config.json read/write, db_path resolution
│       ├── db.rs              // open(), pragmas, migrations
│       ├── models.rs          // DTOs (serde)
│       ├── heatmap.rs         // day_level(), streaks  ← pure fns, unit tests here
│       └── commands/
│           ├── calendar.rs
│           ├── day.rs
│           ├── tasks.rs
│           ├── goals.rs
│           └── settings.rs
└── src/                       // React
    ├── lib/api.ts             // typed invoke wrappers
    ├── lib/types.ts           // mirrors models.rs
    ├── views/{MonthView,YearView,DayView,GoalsView}.tsx
    ├── components/            // DayCell, TaskRow, TimelineColumn, JournalCard,
    │                          // CompleteDayBar, CarryoverBanner, GoalCard, StatsCard…
    └── App.tsx                // zoom-level state machine: years|year|month|day (+ goals overlay)
```

Frontend navigation is a simple state machine (`{ view, cursorDate }`) — no router library needed. React Query keys: `['month', y, m]`, `['day', date]`, `['goals']`, `['stats']`; mutations invalidate the day + its month + stats.

---

## 8. Milestones (build in this order)

1. **M1 — Core data path.** Scaffold Tauri 2 + React + Tailwind. Config file, DB open + migrations, `heatmap.rs` with unit tests. Commands: `get_day`, task CRUD, `update_journal`, `complete_day`. Bare-bones Day view proving the loop: add task → toggle state → journal → complete.
2. **M2 — Month view.** `get_month`, DayCell with all `DayLevel` renderings, today ring, month paging, day↔month navigation, first-run setup (tracking start date, week start).
3. **M3 — Year & goals.** `get_year`, mini-month grids, multi-year scroll. Goals CRUD + tree UI + "next 6 months" rail + `get_stats` card.
4. **M4 — Polish & portability.** Carryover banner, timeline column with drag-to-resize slots, keyboard map, zoom transitions, settings screen with `set_db_path`, `export_json`/`import_json`, clean shutdown. Package builds for Windows + Linux.
5. **M5 — Stretch** (§9), only after M1–M4 are solid.

Acceptance check for M4: copy `streak.db` to a second machine via a git repo, open the app pointed at it, and see identical calendar, streaks, and journal history.

---

## 9. Stretch goals (explicitly not v1)

- **Git sync button:** shell out to `git` (`pull --rebase`, `add`, `commit -m "streak: <date>"`, `push`) in the db folder via `std::process::Command`; surface stderr on failure. Document the binary-conflict caveat.
- **Day templates:** the user's old log repeats the same checklist daily (dr, ex, tk, cdin, thy, le…). A template of tasks auto-inserted into each new day would remove most daily setup friction.
- **`Streak.md` importer:** one-shot parser for the old Obsidian file — `- [ ] 62`-style day blocks with nested checkboxes → tasks; `> [!success]/[!warning]/[!failure]/[!todo]` callouts → journal columns. Day numbers map to dates via `tracking_start_date`. Realistically semi-manual; ship as a CLI/dev command, not UI.
- Light theme, notifications.

---

## 10. Testing

- **Unit (Rust):** exhaustive `day_level()` table tests (boundaries at 0.25/0.50/0.75, cancelled-exclusion, today-vs-past-vs-future, pre-tracking); streak computation with gaps; JSON export→import round-trip on an in-memory DB (`Connection::open_in_memory`).
- **Integration:** command-level tests against a temp-file DB — create/complete a day, verify `get_month` summary matches.
- **Manual smoke per milestone:** the M4 acceptance check above.
