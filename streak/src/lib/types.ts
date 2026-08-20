// Mirrors crates/streak-core/src/models.rs — field names stay snake_case on
// both sides (commands use rename_all = "snake_case" for the same reason).

export type DayLevel =
  | "pre_tracking"
  | "future"
  | "today_open"
  | "missed"
  | "grey"
  | "green1"
  | "green2"
  | "green3"
  | "green4";

export type TaskState = "pending" | "done" | "cancelled";
export type JournalField = "success" | "failure" | "warning" | "todo";
export type GoalStatus = "active" | "done" | "dropped";

/** Dates are ISO 'YYYY-MM-DD' strings everywhere (chrono NaiveDate over IPC). */
export type IsoDate = string;

export interface Task {
  id: number;
  day_date: IsoDate;
  title: string;
  description: string;
  start_time: string | null; // 'HH:MM'
  end_time: string | null;
  state: TaskState;
  sort_order: number;
  created_at: string;
}

export interface DaySummary {
  date: IsoDate;
  level: DayLevel;
  done: number;
  pending: number;
  cancelled: number;
  completed: boolean;
}

export interface DayDetail {
  date: IsoDate;
  day_number: number;
  completed: boolean;
  completed_at: string | null;
  success_note: string;
  failure_note: string;
  warning_note: string;
  todo_note: string;
  carryover_todo: string;
  tasks: Task[];
  level: DayLevel;
}

export interface Goal {
  id: number;
  parent_id: number | null;
  title: string;
  description: string;
  target_date: IsoDate | null;
  status: GoalStatus;
  sort_order: number;
  children: Goal[];
}

export interface Stats {
  current_streak: number;
  best_streak: number;
  month_completion_pct: number;
  day_counter: number;
}

export interface Settings {
  tracking_start_date: IsoDate | null;
  week_start: "mon" | "sun";
  pinned_note: string;
  db_path: string | null;
}
