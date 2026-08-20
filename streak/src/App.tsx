import { useEffect, useState } from "react";
import { format } from "date-fns";
import type { IsoDate } from "./lib/types";
import { fromIso, shiftDays, shiftMonths, todayIso } from "./lib/dates";
import { useDay, useSettings } from "./lib/hooks";
import TopBar from "./components/TopBar";
import MonthView from "./views/MonthView";
import DayView from "./views/DayView";
import YearView from "./views/YearView";
import GoalsView from "./views/GoalsView";
import SettingsOverlay from "./views/SettingsOverlay";
import FirstRun from "./views/FirstRun";

// Zoom continuum (design spec §3): years ⇄ year ⇄ month ⇄ day, plus the goals
// overlay. A plain state machine — no router.
type ViewKind = "month" | "year" | "day";

export default function App() {
  const [view, setView] = useState<ViewKind>("month"); // app opens on current month
  const [cursor, setCursor] = useState<IsoDate>(todayIso());
  const [zoomDir, setZoomDir] = useState<"in" | "out">("in");
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const settings = useSettings();
  const day = useDay(cursor);

  const zoomOut = () => {
    setZoomDir("out");
    if (view === "day") setView("month");
    else if (view === "month") setView("year");
  };

  const openDay = (date: IsoDate) => {
    setZoomDir("in");
    setCursor(date);
    setView("day");
  };

  const openMonth = (year: number, month: number) => {
    setZoomDir("in");
    setCursor(`${year}-${String(month).padStart(2, "0")}-01`);
    setView("month");
  };

  const step = (delta: number) => {
    if (view === "day") setCursor(shiftDays(cursor, delta));
    else if (view === "month") setCursor(shiftMonths(cursor, delta));
    else setCursor(shiftMonths(cursor, delta * 12));
  };

  const jumpToday = () => setCursor(todayIso());

  // Keyboard map (design spec §7).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";

      if (e.key === "Escape") {
        if (settingsOpen) setSettingsOpen(false);
        else if (goalsOpen) setGoalsOpen(false);
        else if (!typing) zoomOut();
        return;
      }
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "ArrowUp") {
        e.preventDefault();
        zoomOut();
      } else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "t" || e.key === "T") jumpToday();
      else if (e.key === "g" || e.key === "G") setGoalsOpen((v) => !v);
      else if ((e.key === "n" || e.key === "N") && view === "day") {
        e.preventDefault();
        window.dispatchEvent(new Event("streak:focus-quickadd"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cursor, goalsOpen, settingsOpen]);

  if (settings.data && settings.data.tracking_start_date === null) {
    return <FirstRun />;
  }

  const titles: Record<ViewKind, { title: string; subtitle?: string; zoomOutLabel: string | null }> = {
    month: {
      title: format(fromIso(cursor), "MMMM yyyy"),
      zoomOutLabel: cursor.slice(0, 4),
    },
    day: {
      title: format(fromIso(cursor), "EEEE, MMMM d yyyy"),
      subtitle: day.data && day.data.day_number >= 1 ? `Day ${day.data.day_number}` : undefined,
      zoomOutLabel: format(fromIso(cursor), "MMMM"),
    },
    year: { title: cursor.slice(0, 4), zoomOutLabel: null },
  };
  const t = titles[view];

  const viewKey =
    view === "month" ? `m-${cursor.slice(0, 7)}` : view === "day" ? `d-${cursor}` : "y";

  return (
    <div className="flex h-full flex-col">
      <TopBar
        zoomOutLabel={t.zoomOutLabel}
        title={t.title}
        subtitle={t.subtitle}
        onZoomOut={zoomOut}
        onToday={jumpToday}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        goalsOpen={goalsOpen}
        onToggleGoals={() => setGoalsOpen((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <div
        key={viewKey}
        className={`flex min-h-0 flex-1 flex-col ${zoomDir === "in" ? "view-enter" : "view-enter-out"}`}
      >
        {view === "month" && (
          <MonthView
            cursor={cursor}
            onOpenDay={openDay}
            onPageMonth={(d) => setCursor(shiftMonths(cursor, d))}
            onOpenGoals={() => setGoalsOpen(true)}
            railVisible
          />
        )}
        {view === "day" && <DayView cursor={cursor} />}
        {view === "year" && <YearView cursor={cursor} onOpenMonth={openMonth} />}
      </div>
      {goalsOpen && <GoalsView onClose={() => setGoalsOpen(false)} />}
      {settingsOpen && <SettingsOverlay onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
