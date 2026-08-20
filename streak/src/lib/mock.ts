// Browser-only mock of the Tauri IPC surface (documentation.md AD-2).
// Lets the full UI run in a plain Vite dev server; mirrors streak-core
// semantics via lib/heatmap.ts. Dev scaffolding — not shipped behavior.
// State persists in localStorage; add ?fresh to the URL to reset and see
// the first-run flow.

import type {
  DayDetail,
  DaySummary,
  Goal,
  GoalStatus,
  IsoDate,
  JournalField,
  Settings,
  Stats,
  Task,
  TaskState,
} from "./types";
import { shiftDays, todayIso } from "./dates";
import { dayCounter, dayLevel, monthCompletionPct, streaks } from "./heatmap";

interface DayRow {
  date: IsoDate;
  completed: boolean;
  completed_at: string | null;
  success_note: string;
  failure_note: string;
  warning_note: string;
  todo_note: string;
}

interface Store {
  days: Record<IsoDate, DayRow>;
  tasks: Task[];
  goals: Omit<Goal, "children">[];
  settings: Record<string, string>;
  nextTaskId: number;
  nextGoalId: number;
}

const LS_KEY = "streak-mock-db";

function emptyDay(date: IsoDate): DayRow {
  return {
    date,
    completed: false,
    completed_at: null,
    success_note: "",
    failure_note: "",
    warning_note: "",
    todo_note: "",
  };
}

function load(): Store {
  if (new URLSearchParams(location.search).has("fresh")) {
    localStorage.removeItem(LS_KEY);
    return { days: {}, tasks: [], goals: [], settings: {}, nextTaskId: 1, nextGoalId: 1 };
  }
  const raw = localStorage.getItem(LS_KEY);
  if (raw) return JSON.parse(raw) as Store;
  return seed();
}

function persist() {
  localStorage.setItem(LS_KEY, JSON.stringify(store));
}

// Deterministic PRNG so the seeded demo history is stable.
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ~61 days of plausible history ending yesterday, so today is "Day 62". */
function seed(): Store {
  const rnd = mulberry32(62);
  const today = todayIso();
  const start = shiftDays(today, -61);
  const s: Store = {
    days: {},
    tasks: [],
    goals: [],
    settings: {
      tracking_start_date: start,
      week_start: "mon",
      pinned_note: "samay simit hai, laksh bade hai",
    },
    nextTaskId: 1,
    nextGoalId: 1,
  };

  const titles = ["Morning block", "DSA — graphs", "Embedded project", "C++ course", "Math", "Reading"];
  const addTask = (date: IsoDate, title: string, state: TaskState, startT: string | null, endT: string | null) => {
    s.tasks.push({
      id: s.nextTaskId++,
      day_date: date,
      title,
      description: "",
      start_time: startT,
      end_time: endT,
      state,
      sort_order: s.tasks.filter((t) => t.day_date === date).length,
      created_at: `${date} 08:00:00`,
    });
  };

  for (let d = start; d < today; d = shiftDays(d, 1)) {
    const missed = rnd() < 0.12; // sprinkle of red days — they should sting
    const total = 3 + Math.floor(rnd() * 4);
    const doneCount = missed ? Math.floor(rnd() * total) : Math.floor(rnd() * (total + 1));
    const row = emptyDay(d);
    for (let i = 0; i < total; i++) {
      const hour = 6 + i * 2;
      addTask(
        d,
        titles[i % titles.length],
        i < doneCount ? "done" : rnd() < 0.15 ? "cancelled" : "pending",
        `${String(hour).padStart(2, "0")}:00`,
        `${String(hour + 2).padStart(2, "0")}:00`,
      );
    }
    if (!missed) {
      row.completed = true;
      row.completed_at = `${d} 22:30:00`;
      row.success_note = doneCount > total / 2 ? "Solid day, kept the chain." : "";
      row.todo_note = d === shiftDays(today, -1) ? "Work on graphs, finish linked list problems on leetcode" : "";
    }
    s.days[d] = row;
  }

  // today: planned but in progress
  addTask(today, "Morning block", "done", "06:00", "08:00");
  addTask(today, "DSA — graphs", "done", "08:00", "09:00");
  addTask(today, "Embedded project", "pending", "09:00", "12:00");
  addTask(today, "C++ course", "cancelled", "13:00", "15:00");
  addTask(today, "Math — linear algebra", "pending", "16:00", "18:00");

  const addGoal = (parent: number | null, title: string, target: IsoDate | null, status: GoalStatus = "active") => {
    const id = s.nextGoalId++;
    s.goals.push({
      id,
      parent_id: parent,
      title,
      description: "",
      target_date: target,
      status,
      sort_order: s.goals.filter((g) => g.parent_id === parent).length,
    });
    return id;
  };

  const coding = addGoal(null, "Coding", null);
  addGoal(coding, "Rust", shiftDays(today, 60), "done");
  addGoal(coding, "C", shiftDays(today, 90));
  addGoal(coding, "C++", shiftDays(today, 120));
  const emb = addGoal(null, "Embedded: performance profiler", shiftDays(today, 75));
  addGoal(emb, "Visualizer", shiftDays(today, 40), "done");
  addGoal(emb, "Sampling engine", shiftDays(today, 70));
  const os = addGoal(null, "OS project", shiftDays(today, 150));
  addGoal(os, "Bootloader", shiftDays(today, 50), "done");
  addGoal(os, "Scheduler", shiftDays(today, 140));
  addGoal(null, "Grind 75", shiftDays(today, 45));
  return s;
}

let store: Store = load();

// ---- helpers mirroring streak-core ----

function trackingStart(): IsoDate | null {
  return store.settings.tracking_start_date ?? null;
}

function effectiveStart(today: IsoDate): IsoDate {
  return trackingStart() ?? today;
}

function countsFor(date: IsoDate): { done: number; pending: number; cancelled: number } {
  let done = 0,
    pending = 0,
    cancelled = 0;
  for (const t of store.tasks) {
    if (t.day_date !== date) continue;
    if (t.state === "done") done++;
    else if (t.state === "pending") pending++;
    else cancelled++;
  }
  return { done, pending, cancelled };
}

function summary(date: IsoDate, today: IsoDate): DaySummary {
  const row = store.days[date];
  const { done, pending, cancelled } = countsFor(date);
  const completed = row?.completed ?? false;
  return {
    date,
    level: dayLevel(date, today, effectiveStart(today), completed, done, pending),
    done,
    pending,
    cancelled,
    completed,
  };
}

function completedDatesAsc(): IsoDate[] {
  return Object.values(store.days)
    .filter((d) => d.completed)
    .map((d) => d.date)
    .sort();
}

function ensureDay(date: IsoDate): DayRow {
  store.days[date] ??= emptyDay(date);
  return store.days[date];
}

function fail(msg: string): never {
  throw new Error(msg);
}

const TIME_RE = /^(\d{2}):(\d{2})$/;
function validateTimes(startT: string | null, endT: string | null) {
  const toMin = (t: string) => {
    const m = TIME_RE.exec(t) ?? fail(`invalid time (expected HH:MM): ${t}`);
    const h = Number(m[1]),
      min = Number(m[2]);
    if (h > 24 || min > 59 || (h === 24 && min !== 0)) fail(`invalid time (expected HH:MM): ${t}`);
    return h * 60 + min;
  };
  const s = startT ? toMin(startT) : null;
  const e = endT ? toMin(endT) : null;
  if (s !== null && e !== null && e <= s) fail("end time must be after start time");
}

// ---- command handlers ----

type Args = Record<string, unknown>;

const handlers: Record<string, (a: Args) => unknown> = {
  get_month: (a) => {
    const today = todayIso();
    const year = a.year as number,
      month = a.month as number;
    const first = `${year}-${String(month).padStart(2, "0")}-01`;
    const out: DaySummary[] = [];
    for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = shiftDays(d, 1)) {
      out.push(summary(d, today));
    }
    return out;
  },
  get_year: (a) => {
    const today = todayIso();
    const year = a.year as number;
    const out: DaySummary[] = [];
    for (let d = `${year}-01-01`; d.slice(0, 4) === String(year); d = shiftDays(d, 1)) {
      out.push(summary(d, today));
    }
    return out;
  },
  get_stats: (): Stats => {
    const today = todayIso();
    const startOpt = trackingStart();
    const start = startOpt ?? today;
    const completed = completedDatesAsc();
    const [current_streak, best_streak] = streaks(completed, start, today);
    return {
      current_streak,
      best_streak,
      month_completion_pct: monthCompletionPct(completed, start, today),
      day_counter: startOpt ? dayCounter(today, startOpt) : 0,
    };
  },
  get_day: (a): DayDetail => {
    const today = todayIso();
    const date = a.date as IsoDate;
    const row = store.days[date] ?? emptyDay(date);
    const prev = store.days[shiftDays(date, -1)];
    const tasks = store.tasks
      .filter((t) => t.day_date === date)
      .sort((x, y) => x.sort_order - y.sort_order || x.id - y.id);
    const { done, pending } = countsFor(date);
    const startOpt = trackingStart();
    return {
      date,
      day_number: startOpt ? dayCounter(date, startOpt) : 0,
      completed: row.completed,
      completed_at: row.completed_at,
      success_note: row.success_note,
      failure_note: row.failure_note,
      warning_note: row.warning_note,
      todo_note: row.todo_note,
      carryover_todo: prev?.todo_note ?? "",
      tasks,
      level: dayLevel(date, today, effectiveStart(today), row.completed, done, pending),
    };
  },
  complete_day: (a) => {
    const date = a.date as IsoDate;
    const today = todayIso();
    if (date > today) fail("cannot complete a future day");
    const row = ensureDay(date);
    row.completed = true;
    const now = new Date();
    row.completed_at = `${today} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:00`;
  },
  reopen_day: (a) => {
    const row = ensureDay(a.date as IsoDate);
    row.completed = false;
    row.completed_at = null;
  },
  update_journal: (a) => {
    const row = ensureDay(a.date as IsoDate);
    const field = a.field as JournalField;
    row[`${field}_note`] = a.text as string;
  },
  create_task: (a): Task => {
    const title = (a.title as string).trim();
    if (!title) fail("task title cannot be empty");
    const startT = (a.start_time as string | null) ?? null;
    const endT = (a.end_time as string | null) ?? null;
    validateTimes(startT, endT);
    const date = a.date as IsoDate;
    ensureDay(date);
    const siblings = store.tasks.filter((t) => t.day_date === date);
    const task: Task = {
      id: store.nextTaskId++,
      day_date: date,
      title,
      description: (a.description as string) ?? "",
      start_time: startT,
      end_time: endT,
      state: "pending",
      sort_order: siblings.length ? Math.max(...siblings.map((t) => t.sort_order)) + 1 : 0,
      created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
    };
    store.tasks.push(task);
    return task;
  },
  update_task: (a): Task => {
    const t = store.tasks.find((x) => x.id === a.id) ?? fail(`task ${a.id} not found`);
    const title = (a.title as string).trim();
    if (!title) fail("task title cannot be empty");
    const startT = (a.start_time as string | null) ?? null;
    const endT = (a.end_time as string | null) ?? null;
    validateTimes(startT, endT);
    Object.assign(t, { title, description: a.description ?? "", start_time: startT, end_time: endT });
    return t;
  },
  set_task_state: (a) => {
    const t = store.tasks.find((x) => x.id === a.id) ?? fail(`task ${a.id} not found`);
    t.state = a.task_state as TaskState;
  },
  reorder_tasks: (a) => {
    const ids = a.ordered_ids as number[];
    ids.forEach((id, i) => {
      const t = store.tasks.find((x) => x.id === id && x.day_date === a.date);
      if (t) t.sort_order = i;
    });
  },
  delete_task: (a) => {
    const i = store.tasks.findIndex((x) => x.id === a.id);
    if (i < 0) fail(`task ${a.id} not found`);
    store.tasks.splice(i, 1);
  },
  copy_tasks: (a): Task[] => {
    const from = a.from as IsoDate;
    const to = a.to as IsoDate;
    if (from === to) fail("cannot copy a day's tasks onto itself");
    const source = store.tasks
      .filter((t) => t.day_date === from && t.state !== "cancelled")
      .sort((x, y) => x.sort_order - y.sort_order || x.id - y.id);
    if (source.length === 0) return [];
    ensureDay(to);
    const siblings = store.tasks.filter((t) => t.day_date === to);
    let next = siblings.length ? Math.max(...siblings.map((t) => t.sort_order)) + 1 : 0;
    const copied = source.map((t) => ({
      ...t,
      id: store.nextTaskId++,
      day_date: to,
      state: "pending" as TaskState,
      sort_order: next++,
      created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
    }));
    store.tasks.push(...copied);
    return copied;
  },
  list_goals: (): Goal[] => {
    const flat = [...store.goals].sort((x, y) => x.sort_order - y.sort_order || x.id - y.id);
    const roots: Goal[] = flat.filter((g) => g.parent_id === null).map((g) => ({ ...g, children: [] }));
    for (const g of flat) {
      if (g.parent_id !== null) {
        roots.find((r) => r.id === g.parent_id)?.children.push({ ...g, children: [] });
      }
    }
    return roots;
  },
  create_goal: (a) => {
    const title = (a.title as string).trim();
    if (!title) fail("goal title cannot be empty");
    const parent = (a.parent_id as number | null) ?? null;
    if (parent !== null) {
      const p = store.goals.find((g) => g.id === parent) ?? fail(`parent goal ${parent} does not exist`);
      if (p.parent_id !== null) fail("goals can only be nested one level deep");
    }
    const siblings = store.goals.filter((g) => g.parent_id === parent);
    const goal = {
      id: store.nextGoalId++,
      parent_id: parent,
      title,
      description: (a.description as string) ?? "",
      target_date: (a.target_date as IsoDate | null) ?? null,
      status: "active" as GoalStatus,
      sort_order: siblings.length ? Math.max(...siblings.map((g) => g.sort_order)) + 1 : 0,
    };
    store.goals.push(goal);
    return { ...goal, children: [] };
  },
  update_goal: (a) => {
    const g = store.goals.find((x) => x.id === a.id) ?? fail(`goal ${a.id} not found`);
    const title = (a.title as string).trim();
    if (!title) fail("goal title cannot be empty");
    Object.assign(g, { title, description: a.description ?? "", target_date: a.target_date ?? null });
  },
  set_goal_status: (a) => {
    const g = store.goals.find((x) => x.id === a.id) ?? fail(`goal ${a.id} not found`);
    g.status = a.status as GoalStatus;
  },
  move_goal: (a) => {
    const g = store.goals.find((x) => x.id === a.id) ?? fail(`goal ${a.id} not found`);
    const parent = (a.new_parent as number | null) ?? null;
    if (parent !== null) {
      if (parent === g.id) fail("a goal cannot be its own parent");
      if (store.goals.some((x) => x.parent_id === g.id)) fail("a goal with sub-goals cannot become a sub-goal");
      const p = store.goals.find((x) => x.id === parent) ?? fail(`parent goal ${parent} does not exist`);
      if (p.parent_id !== null) fail("goals can only be nested one level deep");
    }
    const siblings = store.goals.filter((x) => x.parent_id === parent);
    g.parent_id = parent;
    g.sort_order = siblings.length ? Math.max(...siblings.map((x) => x.sort_order)) + 1 : 0;
  },
  reorder_goals: (a) => {
    const parent = (a.parent_id as number | null) ?? null;
    (a.ordered_ids as number[]).forEach((id, i) => {
      const g = store.goals.find((x) => x.id === id && x.parent_id === parent);
      if (g) g.sort_order = i;
    });
  },
  delete_goal: (a) => {
    const i = store.goals.findIndex((x) => x.id === a.id);
    if (i < 0) fail(`goal ${a.id} not found`);
    const id = store.goals[i].id;
    store.goals = store.goals.filter((g) => g.id !== id && g.parent_id !== id);
  },
  get_settings: (): Settings => ({
    tracking_start_date: trackingStart(),
    week_start: (store.settings.week_start as "mon" | "sun") ?? "mon",
    pinned_note: store.settings.pinned_note ?? "",
    db_path: "(browser mock — data in localStorage)",
  }),
  set_setting: (a) => {
    const key = a.key as string;
    const value = a.value as string;
    if (key === "week_start" && value !== "mon" && value !== "sun") fail("week_start must be 'mon' or 'sun'");
    if (key === "tracking_start_date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`invalid date: ${value}`);
    if (!["tracking_start_date", "week_start", "pinned_note"].includes(key)) fail(`unknown setting: ${key}`);
    store.settings[key] = value;
  },
  set_db_path: () => fail("changing the data file requires the desktop app"),
  export_json: () => exportString(),
  import_json: () => fail("import requires the desktop app"),
};

export function exportString(): string {
  return JSON.stringify(store, null, 2);
}

export function importString(json: string) {
  store = JSON.parse(json) as Store;
  persist();
}

export async function mockInvoke<T>(cmd: string, args: Args = {}): Promise<T> {
  const handler = handlers[cmd];
  if (!handler) throw new Error(`mock: unknown command ${cmd}`);
  const result = handler(args) as T;
  persist();
  return result;
}
