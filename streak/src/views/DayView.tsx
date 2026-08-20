import { useEffect, useMemo, useRef, useState } from "react";
import type { IsoDate, JournalField, TaskState } from "../lib/types";
import { shiftDays, timeToMinutes, todayIso } from "../lib/dates";
import { dayLevel } from "../lib/heatmap";
import { api } from "../lib/api";
import { useDay, useDayMutation, useSettings } from "../lib/hooks";
import { levelHex } from "../components/heat";
import TaskRow from "../components/TaskRow";
import TimeField from "../components/TimeField";
import TimelineColumn from "../components/TimelineColumn";
import JournalCard from "../components/JournalCard";

export default function DayView({ cursor }: { cursor: IsoDate }) {
  const today = todayIso();
  const detail = useDay(cursor);
  const settings = useSettings();
  const isFuture = cursor > today;
  const isMissedPast = !isFuture && cursor < today && detail.data ? !detail.data.completed : false;

  const createTask = useDayMutation(api.createTask);
  const updateTask = useDayMutation(api.updateTask);
  const setTaskState = useDayMutation(api.setTaskState);
  const reorderTasks = useDayMutation(api.reorderTasks);
  const deleteTask = useDayMutation(api.deleteTask);
  const copyTasks = useDayMutation(api.copyTasks);
  const updateJournal = useDayMutation(api.updateJournal);
  const completeDay = useDayMutation(api.completeDay);
  const reopenDay = useDayMutation(api.reopenDay);

  const [carryoverOpen, setCarryoverOpen] = useState(true);
  const [dragId, setDragId] = useState<number | null>(null);
  const [sweep, setSweep] = useState(false);

  // Cmd/Ctrl+Enter completes the day from anywhere in the view (design spec §7).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isFuture && !detail.data?.completed) {
        e.preventDefault();
        setSweep(true);
        completeDay.mutate([cursor]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, isFuture, detail.data?.completed]);

  // Display order: timed tasks chronologically (matching the timeline), then
  // untimed ones in their hand-dragged order. sort_order stays the stored truth.
  const ordered = useMemo(
    () =>
      [...(detail.data?.tasks ?? [])].sort(
        (a, b) =>
          (timeToMinutes(a.start_time) ?? Infinity) - (timeToMinutes(b.start_time) ?? Infinity) ||
          a.sort_order - b.sort_order ||
          a.id - b.id,
      ),
    [detail.data?.tasks],
  );

  if (!detail.data) return <div className="flex-1" />;
  const d = detail.data;

  const done = d.tasks.filter((t) => t.state === "done").length;
  const pending = d.tasks.filter((t) => t.state === "pending").length;
  const cancelled = d.tasks.filter((t) => t.state === "cancelled").length;
  const start = settings.data?.tracking_start_date ?? today;
  // live preview: the color this day would earn if completed right now
  const previewLevel = d.completed ? d.level : dayLevel(cursor, today, start, true, done, pending);

  const toggle = (id: number, state: TaskState) => {
    const next: TaskState = state === "done" ? "pending" : state === "cancelled" ? "pending" : "done";
    setTaskState.mutate([id, next]);
  };

  const dropOn = (targetId: number) => {
    if (dragId === null || dragId === targetId) return;
    const ids = ordered.map((t) => t.id).filter((id) => id !== dragId);
    ids.splice(ids.indexOf(targetId), 0, dragId);
    reorderTasks.mutate([cursor, ids]);
    setDragId(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`flex-1 overflow-y-auto ${isFuture ? "opacity-90 saturate-50" : ""}`}>
        <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
          {d.carryover_todo && (
            <section
              className="rounded-card border border-hairline bg-surface px-3 py-2.5"
              style={{ borderLeft: "3px solid var(--color-todo)" }}
            >
              <button
                onClick={() => setCarryoverOpen(!carryoverOpen)}
                className="font-mono text-xs tracking-widest text-secondary hover:text-primary"
              >
                ▶ FROM YESTERDAY'S TODO
              </button>
              {carryoverOpen && <p className="journal-text mt-1 whitespace-pre-wrap">{d.carryover_todo}</p>}
            </section>
          )}

          {isMissedPast && (
            <section className="flex items-center justify-between rounded-card border border-heat-red/60 bg-heat-red/15 px-3 py-2.5 text-sm">
              <span className="text-secondary">This day was never completed.</span>
              <button
                onClick={() => completeDay.mutate([cursor])}
                className="rounded border border-hairline px-2.5 py-1 text-secondary hover:bg-raised hover:text-primary"
              >
                Complete retroactively
              </button>
            </section>
          )}

          <div className="flex gap-6">
            <section className="min-w-0 flex-1">
              <header className="mb-2 flex items-center gap-3">
                <h2 className="font-mono text-xs tracking-widest text-secondary">TASKS</h2>
                <button
                  onClick={() => copyTasks.mutate([shiftDays(cursor, -1), cursor])}
                  disabled={copyTasks.isPending}
                  title="Copy yesterday's tasks to this day (cancelled ones are skipped)"
                  className="rounded px-1.5 py-0.5 font-mono text-xs text-disabled hover:bg-raised hover:text-primary disabled:opacity-50"
                >
                  ⧉ yesterday
                </button>
                <span className="ml-auto font-mono text-sm text-secondary">
                  {done}/{done + pending} done{cancelled > 0 && ` · ${cancelled} cancelled`}
                </span>
                <span
                  title="Color this day currently earns"
                  className={`h-4 w-4 rounded-sm ${sweep ? "swatch-sweep" : ""}`}
                  style={{ background: levelHex(previewLevel) }}
                />
              </header>

              <QuickAdd
                onAdd={(title, startT, endT) => createTask.mutate([cursor, title, "", startT, endT])}
              />

              <ul className="mt-1 flex flex-col">
                {ordered.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    onToggle={() => toggle(t.id, t.state)}
                    onCancel={() => setTaskState.mutate([t.id, "cancelled"])}
                    onDelete={() => deleteTask.mutate([t.id])}
                    onSave={(title, desc, s, e) => updateTask.mutate([t.id, title, desc, s, e])}
                    draggable={t.start_time === null}
                    onDragStart={() => setDragId(t.id)}
                    onDropOn={() => dropOn(t.id)}
                  />
                ))}
                {d.tasks.length === 0 && (
                  <li className="flex flex-col items-center gap-2 px-2 py-6 text-sm text-disabled">
                    Plan the day…
                    <button
                      onClick={() => copyTasks.mutate([shiftDays(cursor, -1), cursor])}
                      disabled={copyTasks.isPending}
                      className="rounded border border-hairline px-2.5 py-1 text-secondary hover:bg-raised hover:text-primary disabled:opacity-50"
                    >
                      ⧉ Copy yesterday's tasks
                    </button>
                  </li>
                )}
              </ul>
            </section>

            <TimelineColumn tasks={d.tasks} />
          </div>

          <section>
            <h2 className="mb-2 font-mono text-xs tracking-widest text-secondary">JOURNAL</h2>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {(["success", "failure", "warning", "todo"] as JournalField[]).map((f) => (
                <JournalCard
                  key={`${cursor}-${f}`}
                  field={f}
                  value={d[`${f}_note`]}
                  disabled={isFuture}
                  onSave={(text) => updateJournal.mutate([cursor, f, text])}
                />
              ))}
            </div>
          </section>
        </div>
      </div>

      <footer className="sticky bottom-0 flex h-14 shrink-0 items-center gap-3 border-t border-hairline bg-surface px-4">
        <span className="font-mono text-sm text-secondary">
          {done}/{done + pending} done{cancelled > 0 && ` · ${cancelled} cancelled`}
        </span>
        <div className="ml-auto">
          {d.completed ? (
            <span className="flex items-center gap-3 font-mono text-sm text-secondary">
              Completed {d.completed_at?.slice(11, 16)}
              <button
                onClick={() => reopenDay.mutate([cursor])}
                className="rounded border border-hairline px-2.5 py-1 hover:bg-raised hover:text-primary"
              >
                Reopen
              </button>
            </span>
          ) : (
            <button
              disabled={isFuture}
              title={isFuture ? "Unlocks when the day arrives" : "Complete Day (Ctrl+Enter)"}
              onClick={() => {
                setSweep(true);
                completeDay.mutate([cursor]);
              }}
              className="rounded-md bg-heat-4 px-8 py-2 font-semibold text-bg transition
                hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Complete Day
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

/** Quick-add row: title + optional times, Enter adds (design spec §4.3). */
function QuickAdd({ onAdd }: { onAdd: (title: string, start: string | null, end: string | null) => void }) {
  const [title, setTitle] = useState("");
  const [startT, setStartT] = useState("");
  const [endT, setEndT] = useState("");
  // TimeField commits and may fire onEnter in the same tick; state updates
  // haven't flushed by then, so submit reads the times from this ref.
  const times = useRef<{ start: string | null; end: string | null }>({ start: null, end: null });
  const titleRef = useRef<HTMLInputElement>(null);

  // `N` focuses quick-add (design spec §7); App dispatches this event.
  useEffect(() => {
    const focus = () => titleRef.current?.focus();
    window.addEventListener("streak:focus-quickadd", focus);
    return () => window.removeEventListener("streak:focus-quickadd", focus);
  }, []);

  const submit = () => {
    if (!title.trim()) return;
    onAdd(title.trim(), times.current.start, times.current.end);
    setTitle("");
    setStartT("");
    setEndT("");
    times.current = { start: null, end: null };
    titleRef.current?.focus();
  };

  return (
    <div className="flex items-center gap-2 rounded-md border border-hairline bg-surface px-3 py-2">
      <span className="font-mono text-secondary">+</span>
      <input
        ref={titleRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="Task title…"
        className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-disabled focus:outline-none"
      />
      {/* Enter in the start field only commits; end field commits and submits */}
      <TimeField
        value={startT || null}
        onCommit={(v) => {
          times.current.start = v;
          setStartT(v ?? "");
        }}
      />
      <span className="text-disabled">–</span>
      <TimeField
        value={endT || null}
        onCommit={(v) => {
          times.current.end = v;
          setEndT(v ?? "");
        }}
        onEnter={submit}
      />
    </div>
  );
}
