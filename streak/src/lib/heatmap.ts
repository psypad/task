// TypeScript mirror of crates/streak-core/src/heatmap.rs — used by the browser
// mock backend and for the Day view's live "what color would today earn" swatch.
// The Rust version is the source of truth; keep the two in lockstep.

import type { DayLevel, IsoDate } from "./types";
import { shiftDays } from "./dates";

export function dayLevel(
  date: IsoDate,
  today: IsoDate,
  start: IsoDate,
  completed: boolean,
  done: number,
  pending: number,
): DayLevel {
  // ISO date strings compare correctly lexicographically
  if (date < start) return "pre_tracking";
  if (date > today) return "future";
  if (!completed) return date === today ? "today_open" : "missed";
  const countable = done + pending; // cancelled excluded by caller
  if (countable === 0 || done === 0) return "grey";
  const r = done / countable;
  if (r <= 0.25) return "green1";
  if (r <= 0.5) return "green2";
  if (r <= 0.75) return "green3";
  return "green4";
}

export function streaks(
  completedAsc: IsoDate[],
  start: IsoDate,
  today: IsoDate,
): [current: number, best: number] {
  const dates = completedAsc.filter((d) => d >= start && d <= today);
  let best = 0;
  let run = 0;
  let prev: IsoDate | null = null;
  for (const d of dates) {
    run = prev !== null && d === shiftDays(prev, 1) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const set = new Set(dates);
  let current = 0;
  let cursor = set.has(today) ? today : shiftDays(today, -1);
  while (set.has(cursor)) {
    current += 1;
    cursor = shiftDays(cursor, -1);
  }
  return [current, best];
}

export function monthCompletionPct(
  completedAsc: IsoDate[],
  start: IsoDate,
  today: IsoDate,
): number {
  const monthStart = today.slice(0, 8) + "01";
  const windowStart = monthStart > start ? monthStart : start;
  if (windowStart > today) return 0;
  let countable = 0;
  for (let d = windowStart; d <= today; d = shiftDays(d, 1)) countable += 1;
  const done = completedAsc.filter((d) => d >= windowStart && d <= today).length;
  return Math.round((done / countable) * 100);
}

export function dayCounter(date: IsoDate, start: IsoDate): number {
  const ms = Date.parse(date) - Date.parse(start);
  return Math.round(ms / 86_400_000) + 1;
}
