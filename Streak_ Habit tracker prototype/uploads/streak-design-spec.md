# Streak — UI Design Brief

> Working name: **Streak** (rename freely). Desktop app built with Tauri, so design for a resizable desktop window (min ~1024×700, comfortable at 1440×900). This document is the source of truth for screens, states, interactions, and the heatmap color semantics. Where this brief pins something down, follow it exactly; where it leaves an axis free, make one deliberate, memorable choice.

---

## 1. What this product is

Streak replaces a hand-maintained Obsidian markdown log (a single `Streak.md` with numbered days, per-day checklists, and success/warning/failure/todo callouts). It is a **daily execution tracker** for one focused user — a systems programmer grinding through OS dev, embedded projects, DSA, and math.

The daily loop:

1. Plan the day as a list of **time-boxed tasks** (title, description, start–end slot).
2. Work. Mark tasks **done** or **cancelled** as the day unfolds.
3. At night, journal the day in four fixed sections: **Success / Failure / Warning / Todo-for-tomorrow**.
4. Press **Complete Day**.

The payoff is the calendar: every past day is painted like a **GitHub contribution cell**, so consistency — or its absence — is visible from across the room. Red days should sting a little. A wall of green is the entire reward system. No confetti, no badges, no streaks-on-fire emoji. The color of the calendar IS the gamification.

**Personality:** focused, quiet, slightly austere. Think GitHub's contribution graph meets the iOS Calendar app's zoom navigation, with a faint terminal/dev-culture undertone (the user lives in editors and disassemblers). The app should feel like a tool you respect, not an app that cheers for you.

---

## 2. Visual language

### 2.1 Theme

Dark-first. A light theme is explicitly out of scope for v1.

The dark background is a functional choice, not a mood default: the four-step green heatmap ramp, the grey, and the muted red must all stay legible and rankable at a glance, at three sizes (year mini-cell ~10px, month cell ~64–90px, day-view preview strip). Every surface decision serves that.

### 2.2 Color tokens

Heatmap colors are **data semantics — do not restyle them**. Surfaces/text may be tuned if contrast is preserved.

| Token | Hex | Use |
|---|---|---|
| `bg` | `#0D1117` | App background |
| `surface` | `#161B22` | Cards, panels |
| `surface-raised` | `#1C2128` | Hover, popovers |
| `border` | `#30363D` | Hairline borders |
| `text-primary` | `#E6EDF3` | Primary text |
| `text-secondary` | `#8B949E` | Labels, metadata |
| `text-disabled` | `#484F58` | Future-day numbers |
| `heat-1` | `#0E4429` | 1–25% tasks done |
| `heat-2` | `#006D32` | 26–50% |
| `heat-3` | `#26A641` | 51–75% |
| `heat-4` | `#39D353` | 76–100% — "extreme green" |
| `heat-grey` | `#3D444D` | Day completed, zero tasks done |
| `heat-red` | `#8E1519` | Past day never completed. Muted brick, not alarm-red — it should read as a *dead day*, not an error toast |
| `accent` | `#388BFD` | Interactive elements, focus rings, links |
| `journal-success` | `#3FB950` | Success card accent |
| `journal-failure` | `#F85149` | Failure card accent |
| `journal-warning` | `#D29922` | Warning card accent |
| `journal-todo` | `#388BFD` | Todo card accent |

**Today** is marked with a 2px `#E6EDF3` ring (plus bold day number) — never red or green, so the ring reads on top of any fill state.

### 2.3 Typography

Two roles, chosen deliberately:

- **Numerals & data** (day numbers, times, task fractions, the "Day 62" counter): a monospaced or semi-mono face — JetBrains Mono, IBM Plex Mono, or similar. This is the terminal nod and the app's typographic signature. Big mono day-numbers in the month grid should feel like a build log.
- **UI & prose** (task titles, journal text, labels): a clean humanist sans — Inter, IBM Plex Sans, or similar. Journal textareas at a comfortable reading size (~15px, 1.6 line-height).

Restraint elsewhere: 4pt spacing grid, 6px radius on heatmap cells, 10px on cards, hairline borders. Motion 150–200ms ease-out only where it explains something (see §5).

### 2.4 Signature element

The **zoom continuum**: multi-year → year → month → day should feel like one continuous surface you fly in and out of (iOS Calendar style), with the clicked cell scaling up into the next level. This transition, plus the mono numerals over heatmap fills, is the identity. Spend the boldness there; keep everything else disciplined.

---

## 3. Navigation model

```
 Multi-year scroll
      ↑ zoom out
   Year view (12 mini-months)
      ↑ zoom out            App opens here ↓
   Month view  ←──────────────  (current month)
      ↓ click a day
   Day view
```

- App **launches on the current month**.
- Persistent top bar: back/zoom-out control on the left, current context title in the center-left ("July 2026" / "Thursday, July 24"), and on the right: **Today** button, ⟨ ⟩ chevrons (prev/next month or day), **Goals** toggle, settings gear.
- `Esc` or `Cmd/Ctrl+↑` zooms out one level. Clicking a cell (or `Enter` on a keyboard-selected cell) zooms in.

---

## 4. Screens

### 4.1 Month view — home

```
┌────────────────────────────────────────────────────────────┐
│ ⌄2026   July 2026            [Today] ⟨ ⟩   [Goals] ⚙      │
├──────────────────────────────────┬─────────────────────────┤
│  Mon Tue Wed Thu Fri Sat Sun     │  GOALS · next 6 months  │
│  ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐    │  ▸ Embedded: profiler   │
│  │29││30││ 1││ 2││ 3││ 4││ 5│    │    ▓▓▓▓▓░░░  by Oct     │
│  └──┘└──┘└──┘└──┘└──┘└──┘└──┘    │  ▸ OS project           │
│   ... 5–6 week rows of large     │    ▓▓░░░░░░  by Dec     │
│   heatmap cells, day number      │  ▸ Grind 75             │
│   top-left in mono ...           │    ▓▓▓▓░░░░  by Sep     │
│  ┌──┐┌──┐┌╔══╗┌──┐┌──┐...        │  ───────────────────    │
│  │20││21││║24║│25││26│  ← today  │  Streak: 12 days        │
│  └──┘└──┘└╚══╝└──┘└──┘  ringed,  │  Best: 31 · July: 68%   │
│            future dimmed         │  ───────────────────    │
│                                  │  “samay simit hai,      │
│                                  │   laksh bade hai”       │
└──────────────────────────────────┴─────────────────────────┘
```

- **Cells:** large rounded squares (~64–90px depending on window), filled with the day's heatmap color per §6. Day number top-left in mono. On hover: `6/9` task fraction bottom-right in `text-secondary`, cell raises slightly.
- **Today:** white ring + bold number.
- **Future days:** no fill, number in `text-disabled`. They're clickable (planning ahead is allowed — see §4.3 future-day mode).
- **Adjacent-month spill days** (the 29, 30 before the 1st): visible but at 40% opacity, clickable.
- Scroll wheel / trackpad swipe pages prev/next month. Pinch-out or the zoom-out control goes to Year.
- **Right rail — Goals overview** (toggleable, collapses on narrow windows):
  - "Next 6 months" list: goals whose target date falls within 6 months. Each row: title, thin progress bar (from sub-goal completion), target month chip. Click → Goals screen.
  - **Stats card:** current streak (consecutive completed days), best streak, this-month completion %.
  - **Pinned note / quote:** a single editable text slot for a motto (the user keeps Heraclitus and Modi quotes in his current file — honor that habit with one quiet, italic slot).

### 4.2 Year view

- 12 mini-month grids in a 3×4 or 4×3 layout, like the iOS year screen: month label (current month's label in `accent`), then tiny day squares (~10–12px) tinted with heatmap colors. No day numbers at this zoom — the color field is the information.
- **Multi-year:** vertical scroll flows into adjacent years, with a large mono year heading ("2025", "2026") as a sticky section header. Effectively an infinite scroll of the user's life in green and red.
- Click a mini-month → zoom into Month view. Today's cell keeps its ring even at this size (1px).

### 4.3 Day view — the workspace

```
┌────────────────────────────────────────────────────────────┐
│ ⌄July  Thursday, July 24 2026 · Day 62      [Today] ⟨ ⟩ ⚙ │
├────────────────────────────────────────────────────────────┤
│ ▶ FROM YESTERDAY'S TODO                                    │
│   Work on graphs, finish linked list problems on leetcode  │
├───────────────────────────────────────────┬────────────────┤
│ TASKS                        6/9 done ▓▓░ │   06 ─────     │
│ ┌ + Task title…        [09:00]–[10:30] ┐  │   08 ─┃DSA┃    │
│ ├───────────────────────────────────────┤ │   10 ─┃   ┃    │
│ │ ☑ 06:00–08:00  Morning block       ⌄ │  │   12 ─────     │
│ │ ☑ 08:00–09:00  DSA — graphs        ⌄ │  │   14 ─┃SDL┃    │
│ │ ☐ 09:00–12:00  Embedded project    ⌄ │  │   16 ─┃   ┃    │
│ │ ✕ 13:00–15:00  C++ course (cancel) ⌄ │  │   18 ─────     │
│ └───────────────────────────────────────┘ │   ...timeline  │
├───────────────────────────────────────────┴────────────────┤
│ JOURNAL                                                    │
│ ┌ ✓ Success ────────────┐ ┌ ✕ Failure ────────────┐        │
│ │ What worked today     │ │ What went wrong       │        │
│ └───────────────────────┘ └───────────────────────┘        │
│ ┌ ⚠ Warning ────────────┐ ┌ ▶ Todo ───────────────┐        │
│ │ Thoughts, signals     │ │ What must happen       │        │
│ │ about the day         │ │ tomorrow → carries over│        │
│ └───────────────────────┘ └───────────────────────┘        │
├────────────────────────────────────────────────────────────┤
│  6/9 done · 1 cancelled          [    Complete Day    ]    │
└────────────────────────────────────────────────────────────┘
```

**Header:** full date + **"Day N"** counter — days elapsed since the tracking start date (the user currently numbers days by hand: 62, 63…). Mono, quietly prominent.

**Carryover banner:** if yesterday's Todo note is non-empty, pin it at the top with the `journal-todo` accent and label "From yesterday's todo". Read-only — it is a reminder, not an editable field. Collapsible, but returns on next visit.

**Tasks section:**

- **Quick-add row** at the top: title input + start/end time fields. `Enter` adds; times optional.
- **Task row anatomy:** state control · time chip (`09:00–10:30`, click to edit inline) · title · expand chevron revealing a multi-line description. Drag handle for reordering.
- **Three states:**
  - *Pending* — hollow square, normal text.
  - *Done* — filled green check, title stays readable (no strikethrough for done; done is the desired state, not a discard).
  - *Cancelled* — grey ✕, title struck through and dimmed.
  - Click the control to toggle pending ⇄ done. Cancel via right-click context menu or a small ✕ on hover. From cancelled, click restores pending.
- **Section header progress:** "6/9 done · 1 cancelled" plus a small swatch previewing the heatmap color the day would currently earn — live feedback tying the day's work to tomorrow's calendar.
- **Timeline column (right):** a vertical 06:00–24:00 ruler rendering tasks that have time slots as blocks (block color follows task state). Dragging a block's edges adjusts its times; dragging its body moves it. Tasks without times simply don't appear here. Collapsible for small windows.

**Journal section:** four fixed cards in a 2×2 grid (stack vertically under ~1100px width). Each card: colored 3px left border + icon + heading + borderless textarea that autosaves on blur/idle. Placeholder copy:

- **Success** — "What worked today"
- **Failure** — "What went wrong"
- **Warning** — "Thoughts and signals about the day"
- **Todo** — "What must happen tomorrow" (helper text: *carries over to tomorrow's page*)

Plain text with line breaks and `- ` bullets is enough; no rich-text toolbar.

**Complete Day bar:** sticky footer. Left: the day summary. Right: the one large, solid **Complete Day** button (the only big filled button in the app). On click: mark complete, brief fill animation sweeping the preview swatch, button becomes `Completed 22:41 · Reopen`. Completing does **not** lock editing — the heatmap is always computed live; the flag only distinguishes grey/red logic (§6).

**Day-view modes:**

- **Past, never completed:** slim `heat-red`-tinted banner — "This day was never completed" — with a *Complete retroactively* action. (Honesty is the user's job; the tool allows it.)
- **Future day:** tasks are fully plannable, but journal cards and Complete Day are disabled with the note "Unlocks when the day arrives." Everything slightly desaturated.
- `⟨ ⟩` chevrons and `←/→` move between days without leaving the view.

### 4.4 Goals screen

Full-screen overlay or dedicated view (from the Goals toggle):

- Tree of goal cards mirroring the user's current outline (e.g. **Coding** → Rust, C, C++, Python; **Embedded Project** → Visualizer, Performance profiler, Distributed system; **AI/ML** → CUDA, CV, LLMs…).
- **Goal card:** title, optional description, target-date chip ("by Jan 2027"), status (active / done / dropped), nested sub-goals as a checklist. Progress bar = checked sub-goals ÷ total; a goal with no sub-goals gets a manual done-toggle instead.
- "Next 6 months" is not a separate list — it's an automatic filter of goals with target dates inside the window, and it's what the month-view rail shows.
- Inline add/edit; drag to reorder and to re-nest one level.

### 4.5 First run & empty states

- **First run:** a single quiet setup card — pick the **tracking start date** (days before it render neutral, not red; this also anchors the "Day N" counter) and week start (Mon/Sun). Nothing else.
- **Empty day:** quick-add placeholder "Plan the day…"; journal placeholders as above. An empty screen is an invitation, not a sad illustration.
- **Empty goals:** "Add your first goal" inline row, nothing more.

---

## 5. Motion

- **Zoom transitions** (the signature): the clicked month/day cell scales up into the next view; zooming out reverses it. 200ms, ease-out. Respect `prefers-reduced-motion` by crossfading instead.
- Complete Day: single sweep animation on the preview swatch → cell color. No particles, no confetti.
- Everything else: 150ms opacity/transform micro-transitions only.

---

## 6. Heatmap rules — canonical

Applied identically at every zoom level; only cell size changes. `ratio = done ÷ (done + pending)`; **cancelled tasks are excluded from the denominator**.

| Condition | Fill |
|---|---|
| Date before tracking start | none (neutral, dimmed number) |
| Future date | none, `text-disabled` number |
| **Today**, not yet completed | none + white ring (never red mid-day) |
| Past day, Complete Day never pressed | `heat-red` |
| Completed, zero tasks done (or no countable tasks) | `heat-grey` |
| Completed, ratio ∈ (0, .25] | `heat-1` |
| Completed, ratio ∈ (.25, .50] | `heat-2` |
| Completed, ratio ∈ (.50, .75] | `heat-3` |
| Completed, ratio ∈ (.75, 1.0] | `heat-4` |

---

## 7. Keyboard map (desktop-first)

| Key | Action |
|---|---|
| `←` `→` | Prev/next day (day view) or month (month view) |
| `T` | Jump to today |
| `N` | Focus quick-add (day view) |
| `Cmd/Ctrl+Enter` | Complete Day |
| `Esc` / `Cmd/Ctrl+↑` | Zoom out one level |
| `Enter` | Zoom into selected cell |
| `G` | Toggle goals |

Visible focus rings (`accent`) on all interactive elements.

---

## 8. Out of scope for v1

Light theme, notifications/reminders, mobile layout, multi-user, recurring-task templates (a likely v2: the user's old log repeats the same 9-item checklist daily), md import UI.
