import type { DaySummary } from "../lib/types";
import { levelFill } from "./heat";

interface Props {
  summary: DaySummary;
  isToday: boolean;
  inMonth: boolean; // adjacent-month spill days render at 40% opacity
  onClick: () => void;
}

/** Large month-view heatmap cell: day number top-left in mono, task fraction
 *  on hover, white ring for today (never red or green — design spec §2.2). */
export default function DayCell({ summary, isToday, inMonth, onClick }: Props) {
  const day = Number(summary.date.slice(8, 10));
  const numberColor =
    summary.level === "future"
      ? "text-disabled"
      : summary.level === "pre_tracking"
        ? "text-disabled"
        : summary.level === "green3" || summary.level === "green4"
          ? "text-bg"
          : "text-primary";
  const fraction = summary.done + summary.pending > 0 ? `${summary.done}/${summary.done + summary.pending}` : "";

  return (
    <button
      onClick={onClick}
      aria-label={summary.date}
      className={`group relative aspect-square rounded-cell border border-hairline text-left
        transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lg
        ${levelFill(summary.level)}
        ${isToday ? "ring-2 ring-primary ring-inset" : ""}
        ${inMonth ? "" : "opacity-40"}`}
    >
      <span
        className={`absolute left-1.5 top-1 font-mono text-sm ${numberColor} ${isToday ? "font-bold" : ""}`}
      >
        {day}
      </span>
      {fraction && (
        <span
          className={`absolute bottom-1 right-1.5 font-mono text-[11px] opacity-0 transition-opacity
            duration-150 group-hover:opacity-100 ${
              summary.level === "green3" || summary.level === "green4" ? "text-bg" : "text-secondary"
            }`}
        >
          {fraction}
        </span>
      )}
    </button>
  );
}
