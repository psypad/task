import { useMemo, useRef } from "react";
import { addDays, endOfWeek, format, startOfWeek } from "date-fns";
import type { DaySummary, Goal, IsoDate } from "../lib/types";
import { fromIso, shiftMonths, toIso, todayIso } from "../lib/dates";
import { useGoals, useMonth, useSettings, useStats } from "../lib/hooks";
import { api } from "../lib/api";
import { useAutosave } from "../components/useAutosave";
import DayCell from "../components/DayCell";

interface Props {
  cursor: IsoDate; // any date inside the displayed month
  onOpenDay: (date: IsoDate) => void;
  onPageMonth: (delta: number) => void;
  onOpenGoals: () => void;
  railVisible: boolean;
}

export default function MonthView({ cursor, onOpenDay, onPageMonth, onOpenGoals, railVisible }: Props) {
  const today = todayIso();
  const year = Number(cursor.slice(0, 4));
  const month = Number(cursor.slice(5, 7));
  const settings = useSettings();
  const weekStartsOn = settings.data?.week_start === "sun" ? 0 : 1;

  const cur = useMonth(year, month);
  const prevIso = shiftMonths(cursor, -1);
  const nextIso = shiftMonths(cursor, 1);
  const prev = useMonth(Number(prevIso.slice(0, 4)), Number(prevIso.slice(5, 7)));
  const next = useMonth(Number(nextIso.slice(0, 4)), Number(nextIso.slice(5, 7)));

  const byDate = useMemo(() => {
    const m = new Map<IsoDate, DaySummary>();
    for (const list of [prev.data, cur.data, next.data]) {
      for (const s of list ?? []) m.set(s.date, s);
    }
    return m;
  }, [prev.data, cur.data, next.data]);

  const gridDates = useMemo(() => {
    const first = fromIso(`${cursor.slice(0, 7)}-01`);
    const last = fromIso(cur.data?.at(-1)?.date ?? toIso(first));
    const from = startOfWeek(first, { weekStartsOn });
    const to = endOfWeek(last, { weekStartsOn });
    const days: IsoDate[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(toIso(d));
    return days;
  }, [cursor, cur.data, weekStartsOn]);

  const weekdays = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) => format(addDays(base, i), "EEE"));
  }, [weekStartsOn]);

  // Trackpad/wheel pages months; accumulate so one gesture = one page.
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<number | undefined>(undefined);
  const onWheel = (e: React.WheelEvent) => {
    wheelAcc.current += e.deltaY;
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => (wheelAcc.current = 0), 250);
    if (Math.abs(wheelAcc.current) > 160) {
      onPageMonth(wheelAcc.current > 0 ? 1 : -1);
      wheelAcc.current = 0;
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <main className="min-w-0 flex-1 overflow-y-auto p-4" onWheel={onWheel}>
        <div className="mx-auto mb-2 grid w-full max-w-3xl grid-cols-7 gap-2">
          {weekdays.map((w) => (
            <div key={w} className="text-center font-mono text-xs text-secondary">
              {w}
            </div>
          ))}
        </div>
        {/* width-driven aspect-square cells: rows follow column width, so cells
            stay square (~64–90px per design §4.1) without overflowing tracks */}
        <div className="mx-auto grid w-full max-w-3xl grid-cols-7 gap-2">
          {gridDates.map((date) => {
            const s =
              byDate.get(date) ??
              ({ date, level: "future", done: 0, pending: 0, cancelled: 0, completed: false } as DaySummary);
            return (
              <DayCell
                key={date}
                summary={s}
                isToday={date === today}
                inMonth={date.slice(0, 7) === cursor.slice(0, 7)}
                onClick={() => onOpenDay(date)}
              />
            );
          })}
        </div>
      </main>
      {railVisible && <GoalsRail onOpenGoals={onOpenGoals} />}
    </div>
  );
}

/** Right rail (design spec §4.1): next-6-months goals, stats, pinned note. */
function GoalsRail({ onOpenGoals }: { onOpenGoals: () => void }) {
  const goals = useGoals();
  const stats = useStats();
  const settings = useSettings();

  const horizon = useMemo(() => {
    const today = todayIso();
    const limit = shiftMonths(today, 6);
    // Reasoning: the spec calls this "next 6 months", but filtering strictly on
    // that window made two useful goals invisible — a goal you just created
    // (no date yet) and one whose deadline has slipped past. Both are exactly
    // what a rail should nag you about, so only *far-future* goals are hidden.
    return (goals.data ?? [])
      .filter((g) => g.status === "active" && (effectiveTarget(g) ?? "") <= limit)
      .sort((a, b) => {
        // overdue first, then nearest deadline, then undated
        const ta = effectiveTarget(a) ?? "9999";
        const tb = effectiveTarget(b) ?? "9999";
        return ta < tb ? -1 : ta > tb ? 1 : 0;
      });
  }, [goals.data]);

  const note = useAutosave(settings.data?.pinned_note ?? "", (text) => {
    void api.setSetting("pinned_note", text).then(() => settings.refetch());
  });

  return (
    <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l border-hairline p-4">
      <section>
        <button
          onClick={onOpenGoals}
          className="mb-2 font-mono text-xs tracking-widest text-secondary hover:text-primary"
        >
          GOALS · NEXT 6 MONTHS
        </button>
        <div className="flex flex-col gap-3">
          {horizon.length === 0 && (
            <button onClick={onOpenGoals} className="text-left text-sm text-secondary hover:text-primary">
              Add your first goal
            </button>
          )}
          {horizon.map((g) => (
            <RailGoal key={g.id} goal={g} onClick={onOpenGoals} />
          ))}
        </div>
      </section>

      <section className="rounded-card border border-hairline bg-surface p-3">
        <div className="flex flex-col gap-1 font-mono text-sm">
          <div>
            <span className="text-secondary">Streak: </span>
            <span className="font-semibold">{stats.data?.current_streak ?? "—"} days</span>
          </div>
          <div className="text-secondary">
            Best: {stats.data?.best_streak ?? "—"} · This month: {stats.data?.month_completion_pct ?? "—"}%
          </div>
        </div>
      </section>

      <section className="mt-auto">
        <textarea
          value={note.value}
          onChange={(e) => note.onChange(e.target.value)}
          onBlur={note.flush}
          rows={2}
          placeholder="Pinned note…"
          className="w-full resize-none rounded-card border border-transparent bg-transparent p-2 text-sm
            italic text-secondary placeholder:text-disabled hover:border-hairline focus:border-hairline
            focus:text-primary focus:outline-none"
        />
      </section>
    </aside>
  );
}

/** A goal's own deadline, else the soonest one among its sub-goals. */
function effectiveTarget(goal: Goal): IsoDate | null {
  const dates = [goal.target_date, ...goal.children.map((c) => c.target_date)].filter(
    (d): d is IsoDate => d !== null,
  );
  return dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : null;
}

function RailGoal({ goal, onClick }: { goal: Goal; onClick: () => void }) {
  const total = goal.children.length;
  const done = goal.children.filter((c) => c.status === "done").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : goal.status === "done" ? 100 : 0;
  const target = effectiveTarget(goal);
  const today = todayIso();
  const overdue = target !== null && target < today;
  // "by Oct" is only unambiguous inside the current year; past-due goals can be
  // a year back, so those spell out the year.
  const chipFormat = target && target.slice(0, 4) === today.slice(0, 4) ? "MMM" : "MMM yyyy";

  return (
    <button onClick={onClick} className="group text-left">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm group-hover:text-primary">▸ {goal.title}</span>
        {target && (
          <span
            title={overdue ? "Past its target date" : undefined}
            className={`shrink-0 font-mono text-[11px] ${overdue ? "text-failure" : "text-secondary"}`}
          >
            by {format(fromIso(target), chipFormat)}
          </span>
        )}
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded bg-hairline">
        <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
      </div>
    </button>
  );
}
