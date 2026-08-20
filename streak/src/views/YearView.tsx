import { useEffect, useMemo, useRef } from "react";
import { addDays, format, getDay, startOfMonth } from "date-fns";
import type { DaySummary, IsoDate } from "../lib/types";
import { fromIso, todayIso } from "../lib/dates";
import { useSettings, useYear } from "../lib/hooks";
import { levelFill } from "../components/heat";

interface Props {
  cursor: IsoDate;
  onOpenMonth: (year: number, month: number) => void;
}

/** Multi-year scroll of 12-mini-month grids (design spec §4.2): the color
 *  field is the information — no day numbers at this zoom. */
export default function YearView({ cursor, onOpenMonth }: Props) {
  const today = todayIso();
  const settings = useSettings();
  const startYear = settings.data?.tracking_start_date
    ? Number(settings.data.tracking_start_date.slice(0, 4))
    : Number(today.slice(0, 4));
  const years = useMemo(() => {
    const current = Number(today.slice(0, 4));
    const from = Math.min(startYear, current) - 1;
    const out: number[] = [];
    for (let y = from; y <= current + 1; y++) out.push(y);
    return out;
  }, [startYear, today]);

  // land on the cursor's year, not the top of history
  const containerRef = useRef<HTMLDivElement>(null);
  const cursorYear = Number(cursor.slice(0, 4));
  useEffect(() => {
    containerRef.current
      ?.querySelector(`[data-year="${cursorYear}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [cursorYear]);

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
      {years.map((y) => (
        <YearBlock key={y} year={y} onOpenMonth={onOpenMonth} />
      ))}
    </div>
  );
}

function YearBlock({ year, onOpenMonth }: { year: number; onOpenMonth: (y: number, m: number) => void }) {
  const data = useYear(year);
  const today = todayIso();
  const currentMonth = today.slice(0, 7);
  const settings = useSettings();
  const weekStartsOn = settings.data?.week_start === "sun" ? 0 : 1;

  const byMonth = useMemo(() => {
    const months: DaySummary[][] = Array.from({ length: 12 }, () => []);
    for (const s of data.data ?? []) months[Number(s.date.slice(5, 7)) - 1].push(s);
    return months;
  }, [data.data]);

  return (
    <section data-year={year} className="mx-auto max-w-5xl px-6 pb-10">
      <h2 className="sticky top-0 z-10 bg-bg py-3 font-mono text-3xl font-bold">{year}</h2>
      <div className="grid grid-cols-3 gap-x-8 gap-y-6 xl:grid-cols-4">
        {byMonth.map((days, i) => {
          const monthIso = `${year}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              key={i}
              onClick={() => onOpenMonth(year, i + 1)}
              className="rounded-card p-2 text-left transition-colors hover:bg-surface"
            >
              <div
                className={`mb-1.5 text-sm font-medium ${
                  monthIso === currentMonth ? "text-accent" : "text-secondary"
                }`}
              >
                {format(startOfMonth(fromIso(`${monthIso}-01`)), "MMM")}
              </div>
              <MiniMonth days={days} today={today} weekStartsOn={weekStartsOn} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MiniMonth({
  days,
  today,
  weekStartsOn,
}: {
  days: DaySummary[];
  today: IsoDate;
  weekStartsOn: 0 | 1;
}) {
  if (days.length === 0) return <div className="h-[72px]" />;
  // leading pad so weekday columns line up
  const firstDow = getDay(fromIso(days[0].date)); // 0 = Sun
  const pad = (firstDow - weekStartsOn + 7) % 7;
  const cells: (DaySummary | null)[] = [...Array<null>(pad).fill(null), ...days];
  void addDays; // (date-fns imported for potential padding math; keep tree-shaken)

  return (
    <div className="grid w-fit grid-cols-7 gap-[3px]">
      {cells.map((s, i) =>
        s === null ? (
          <span key={`p${i}`} className="h-[11px] w-[11px]" />
        ) : (
          <span
            key={s.date}
            className={`h-[11px] w-[11px] rounded-[2px] ${levelFill(s.level)} ${
              s.date === today ? "ring-1 ring-primary" : ""
            } ${s.level === "future" || s.level === "pre_tracking" ? "opacity-40" : ""}`}
          />
        ),
      )}
    </div>
  );
}
