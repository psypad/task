import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { todayIso } from "../lib/dates";
import DateField from "../components/DateField";

/** One quiet setup card (design spec §4.5): tracking start date + week start.
 *  Nothing else. */
export default function FirstRun() {
  const [start, setStart] = useState(todayIso());
  const [weekStart, setWeekStart] = useState<"mon" | "sun">("mon");
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();

  const begin = async () => {
    setSaving(true);
    await api.setSetting("tracking_start_date", start);
    await api.setSetting("week_start", weekStart);
    await qc.invalidateQueries();
  };

  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-full max-w-sm rounded-card border border-hairline bg-surface p-6">
        <h1 className="font-mono text-lg font-bold">Streak</h1>
        <p className="mt-1 text-sm text-secondary">
          Pick the day your tracking starts. Days before it stay neutral — not red.
        </p>
        <div className="mt-5 flex flex-col gap-4 text-sm">
          <label className="flex items-center justify-between">
            <span className="text-secondary">Tracking start date</span>
            <DateField
              value={start}
              max={todayIso()}
              allowEmpty={false}
              onCommit={(d) => d && setStart(d)}
            />
          </label>
          <label className="flex items-center justify-between">
            <span className="text-secondary">Week starts on</span>
            <select
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value as "mon" | "sun")}
              className="rounded border border-hairline bg-bg px-2 py-1 text-xs"
            >
              <option value="mon">Monday</option>
              <option value="sun">Sunday</option>
            </select>
          </label>
          <button
            onClick={() => void begin()}
            disabled={saving}
            className="mt-2 rounded-md bg-heat-4 py-2 font-semibold text-bg hover:brightness-110 disabled:opacity-50"
          >
            Start tracking
          </button>
        </div>
      </div>
    </div>
  );
}
