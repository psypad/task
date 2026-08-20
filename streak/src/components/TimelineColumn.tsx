import { useState } from "react";
import type { Task } from "../lib/types";
import { timeToMinutes } from "../lib/dates";

const DAY_START = 6 * 60; // ruler runs 06:00–24:00 (design spec §4.3)
const DAY_END = 24 * 60;
const PX_PER_HOUR = 28;

/** Read-only vertical ruler of the day's timed tasks. Untimed tasks simply
 *  don't appear; a task with only a start time shows as a dashed one-hour
 *  block. (Drag-to-resize is an M4 polish item — see documentation.md.) */
export default function TimelineColumn({ tasks }: { tasks: Task[] }) {
  const [open, setOpen] = useState(true);
  const timed = tasks.filter((t) => timeToMinutes(t.start_time) !== null);
  const height = ((DAY_END - DAY_START) / 60) * PX_PER_HOUR;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="shrink-0 self-start rounded px-2 py-1 font-mono text-xs text-secondary hover:bg-raised"
        title="Show timeline"
      >
        ⟨ timeline
      </button>
    );
  }

  return (
    <aside className="w-44 shrink-0">
      <button
        onClick={() => setOpen(false)}
        className="mb-1 font-mono text-xs tracking-widest text-secondary hover:text-primary"
        title="Hide timeline"
      >
        TIMELINE ⟩
      </button>
      <div className="relative" style={{ height }}>
        {Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => {
          const hour = 6 + i;
          return (
            <div
              key={hour}
              className="absolute left-0 right-0 border-t border-hairline/60"
              style={{ top: i * PX_PER_HOUR }}
            >
              <span className="absolute -top-2 left-0 bg-bg pr-1 font-mono text-[10px] text-disabled">
                {String(hour).padStart(2, "0")}
              </span>
            </div>
          );
        })}
        {timed.map((t) => {
          const start = Math.max(timeToMinutes(t.start_time)!, DAY_START);
          const endRaw = timeToMinutes(t.end_time);
          const end = Math.min(endRaw ?? start + 60, DAY_END); // open-ended → 1h ghost
          if (end <= start) return null;
          const top = ((start - DAY_START) / 60) * PX_PER_HOUR;
          const blockHeight = Math.max(((end - start) / 60) * PX_PER_HOUR, 14);
          const style =
            t.state === "done"
              ? "border-heat-3 bg-heat-1/70 text-primary"
              : t.state === "cancelled"
                ? "border-heat-grey bg-heat-grey/30 text-disabled line-through"
                : "border-accent/70 bg-accent/10 text-primary";
          return (
            <div
              key={t.id}
              className={`absolute left-7 right-0 overflow-hidden rounded border px-1.5 py-0.5 text-[11px]
                ${style} ${endRaw === null ? "border-dashed" : ""}`}
              style={{ top, height: blockHeight }}
              title={`${t.start_time}–${t.end_time ?? "?"} ${t.title}`}
            >
              {t.title}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
