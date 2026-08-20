// Typed IPC wrappers (tech spec §5). Inside Tauri every call goes over invoke;
// in a plain browser it falls through to the in-memory mock (AD-2).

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
import { mockInvoke } from "./mock";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(cmd, args);
  }
  return mockInvoke<T>(cmd, args);
}

export const api = {
  // calendar
  getMonth: (year: number, month: number) => call<DaySummary[]>("get_month", { year, month }),
  getYear: (year: number) => call<DaySummary[]>("get_year", { year }),
  getStats: () => call<Stats>("get_stats"),
  // day
  getDay: (date: IsoDate) => call<DayDetail>("get_day", { date }),
  completeDay: (date: IsoDate) => call<void>("complete_day", { date }),
  reopenDay: (date: IsoDate) => call<void>("reopen_day", { date }),
  updateJournal: (date: IsoDate, field: JournalField, text: string) =>
    call<void>("update_journal", { date, field, text }),
  // tasks
  createTask: (
    date: IsoDate,
    title: string,
    description: string,
    start_time: string | null,
    end_time: string | null,
  ) => call<Task>("create_task", { date, title, description, start_time, end_time }),
  updateTask: (
    id: number,
    title: string,
    description: string,
    start_time: string | null,
    end_time: string | null,
  ) => call<Task>("update_task", { id, title, description, start_time, end_time }),
  setTaskState: (id: number, task_state: TaskState) =>
    call<void>("set_task_state", { id, task_state }),
  reorderTasks: (date: IsoDate, ordered_ids: number[]) =>
    call<void>("reorder_tasks", { date, ordered_ids }),
  deleteTask: (id: number) => call<void>("delete_task", { id }),
  copyTasks: (from: IsoDate, to: IsoDate) => call<Task[]>("copy_tasks", { from, to }),
  // goals
  listGoals: () => call<Goal[]>("list_goals"),
  createGoal: (
    parent_id: number | null,
    title: string,
    description: string,
    target_date: IsoDate | null,
  ) => call<Goal>("create_goal", { parent_id, title, description, target_date }),
  updateGoal: (id: number, title: string, description: string, target_date: IsoDate | null) =>
    call<void>("update_goal", { id, title, description, target_date }),
  setGoalStatus: (id: number, status: GoalStatus) => call<void>("set_goal_status", { id, status }),
  moveGoal: (id: number, new_parent: number | null) => call<void>("move_goal", { id, new_parent }),
  reorderGoals: (parent_id: number | null, ordered_ids: number[]) =>
    call<void>("reorder_goals", { parent_id, ordered_ids }),
  deleteGoal: (id: number) => call<void>("delete_goal", { id }),
  // settings & data
  getSettings: () => call<Settings>("get_settings"),
  setSetting: (key: string, value: string) => call<void>("set_setting", { key, value }),
};

/** Export the whole DB as diffable JSON — save dialog in Tauri, download in browser. */
export async function exportToFile(): Promise<void> {
  if (isTauri) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      defaultPath: "streak.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (path) await call<void>("export_json", { path });
    return;
  }
  const { exportString } = await import("./mock");
  const blob = new Blob([exportString()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "streak.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Restore from a JSON snapshot — open dialog in Tauri, file input in browser. */
export async function importFromFile(): Promise<boolean> {
  if (isTauri) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      multiple: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (typeof path !== "string") return false;
    await call<void>("import_json", { path });
    return true;
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(false);
      const { importString } = await import("./mock");
      importString(await file.text());
      resolve(true);
    };
    input.click();
  });
}
