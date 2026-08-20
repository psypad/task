# Streak

Local-first daily execution tracker: time-boxed tasks, a four-part nightly journal
(Success / Failure / Warning / Todo), one **Complete Day** button, and a GitHub-style
heatmap calendar where a wall of green is the entire reward system.

Specs live next to this repo: `../streak-technical-spec.md` (stack, schema, IPC) and
`../Streak_ Habit tracker prototype/uploads/streak-design-spec.md` (screens, colors).
Build history: `../documentation.md`; error log: `../defects.md`.

## Layout

```
crates/streak-core   all business logic (rusqlite, chrono) — cargo test runs here
src-tauri            thin Tauri 2 shell: #[tauri::command] wrappers + window config
src/                 React 18 + TypeScript + Vite + Tailwind v4 frontend
```

`src-tauri` is excluded from the workspace `default-members`, so plain `cargo test` /
`cargo build` never require the GUI system libraries.

## Development

```sh
npm install
npm run dev        # browser preview with an in-memory mock backend (localStorage)
cargo test         # 24 unit + integration tests over the real SQLite logic
```

The browser preview seeds ~61 days of demo history; open `/?fresh` to reset and see the
first-run flow. Data semantics in the mock mirror `streak-core` (`src/lib/heatmap.ts` is a
line-for-line port of `heatmap.rs`).

## Desktop app (Tauri)

Linux build prerequisites — Debian/Ubuntu:

```sh
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Fedora (41+; verified on Fedora 44):

```sh
sudo dnf install webkit2gtk4.1-devel gtk3-devel openssl-devel curl wget file \
  @development-tools
```

The apt list's `libayatana-appindicator3`, `librsvg2` and `libxdo` have no counterpart here
on purpose: the app has no tray icon, ships pre-rasterized PNG icons, and never simulates
input. `rpmbuild` is not needed either — Tauri's RPM bundler is pure Rust.

Then:

```sh
npm run tauri dev     # develop against the real SQLite backend
npm run tauri build   # package (add icons first: npm run tauri icon <png>)
```

`bundle.targets` is `"all"`; pass `--bundles` to pick. On Fedora:

```sh
npm run tauri build -- --bundles rpm    # → target/release/bundle/rpm/Streak-0.1.0-1.x86_64.rpm
sudo dnf install ./target/release/bundle/rpm/Streak-0.1.0-1.x86_64.rpm
```

The package is unsigned, installs `/usr/bin/streak` plus a desktop entry and hicolor icons,
and requires only `webkit2gtk4.1` and `gtk3` at runtime. `--bundles appimage` builds the
portable image instead (downloads `linuxdeploy` during the build).

## Data & sync

One SQLite file, rollback journal (no WAL sidecars). Default location: the app config dir;
point it into a git repo from **Settings → Data file** and sync with plain
`git add streak.db && git commit && git push` / `git pull`. **Settings → Export JSON**
writes a stably-ordered snapshot for human-readable diffs and disaster recovery
(Import JSON restores it).

## Keyboard

`←/→` prev/next · `T` today · `N` quick-add · `Ctrl/Cmd+Enter` complete day ·
`Esc` / `Ctrl/Cmd+↑` zoom out · `G` goals
