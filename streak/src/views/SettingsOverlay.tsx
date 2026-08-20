import { useQueryClient } from "@tanstack/react-query";
import { api, exportToFile, importFromFile, isTauri } from "../lib/api";
import { useSettings } from "../lib/hooks";
import DateField from "../components/DateField";

export default function SettingsOverlay({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const qc = useQueryClient();
  const s = settings.data;

  const set = async (key: string, value: string) => {
    await api.setSetting(key, value);
    await qc.invalidateQueries(); // start date / week start recolor everything
  };

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-bg/95 pt-16 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-card border border-hairline bg-surface p-5">
        <header className="mb-4 flex items-center">
          <h2 className="font-mono text-sm font-bold tracking-widest">SETTINGS</h2>
          <button
            onClick={onClose}
            className="ml-auto rounded px-2 font-mono text-secondary hover:bg-raised hover:text-primary"
          >
            ✕
          </button>
        </header>

        <div className="flex flex-col gap-4 text-sm">
          <label className="flex items-center justify-between gap-3">
            <span className="text-secondary">Tracking start date</span>
            <DateField
              value={s?.tracking_start_date ?? null}
              allowEmpty={false}
              onCommit={(d) => d && void set("tracking_start_date", d)}
            />
          </label>
          <p className="-mt-2 text-xs text-disabled">
            Days before this render neutral, not red — it also anchors the "Day N" counter.
          </p>

          <label className="flex items-center justify-between gap-3">
            <span className="text-secondary">Week starts on</span>
            <select
              value={s?.week_start ?? "mon"}
              onChange={(e) => void set("week_start", e.target.value)}
              className="rounded border border-hairline bg-bg px-2 py-1 text-xs"
            >
              <option value="mon">Monday</option>
              <option value="sun">Sunday</option>
            </select>
          </label>

          <div className="border-t border-hairline pt-4">
            <div className="mb-1 text-secondary">Data file</div>
            <div className="truncate rounded bg-bg px-2 py-1.5 font-mono text-xs text-disabled" title={s?.db_path ?? ""}>
              {s?.db_path ?? "—"}
            </div>
            {!isTauri && (
              <p className="mt-1 text-xs text-disabled">
                Browser preview stores data in localStorage; moving the data file needs the desktop app.
              </p>
            )}
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => void exportToFile()}
              className="flex-1 rounded border border-hairline px-3 py-1.5 text-secondary hover:bg-raised hover:text-primary"
            >
              Export JSON
            </button>
            <button
              onClick={() =>
                void importFromFile().then((ok) => {
                  if (ok) void qc.invalidateQueries();
                })
              }
              className="flex-1 rounded border border-hairline px-3 py-1.5 text-secondary hover:bg-raised hover:text-primary"
            >
              Import JSON
            </button>
          </div>
          <p className="-mt-2 text-xs text-disabled">
            Commit <span className="font-mono">streak.db</span> (and the JSON snapshot for diffs) to
            your Gitea repo to move data between machines.
          </p>
        </div>
      </div>
    </div>
  );
}
