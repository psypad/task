import { useEffect, useState } from "react";
import type { Task } from "../lib/types";
import TimeField from "./TimeField";
import { useAutosave } from "./useAutosave";

interface Props {
  task: Task;
  onToggle: () => void; // pending ⇄ done; cancelled → pending
  onCancel: () => void;
  onDelete: () => void;
  onSave: (title: string, description: string, start: string | null, end: string | null) => void;
  draggable: boolean;
  onDragStart: () => void;
  onDropOn: () => void;
}

/** State control · time chip · title · expand chevron (design spec §4.3).
 *  Done keeps its title readable — done is the desired state, not a discard. */
export default function TaskRow(p: Props) {
  const [open, setOpen] = useState(false);
  const t = p.task;
  const desc = useAutosave(t.description, (text) =>
    p.onSave(t.title, text, t.start_time, t.end_time),
  );

  const [titleDraft, setTitleDraft] = useState(t.title);
  useEffect(() => setTitleDraft(t.title), [t.title]);
  const commitTitle = () => {
    const v = titleDraft.trim();
    if (v && v !== t.title) p.onSave(v, desc.value, t.start_time, t.end_time);
    else setTitleDraft(t.title);
  };

  const stateControl =
    t.state === "done" ? (
      <button
        onClick={p.onToggle}
        title="Mark pending"
        className="flex h-5 w-5 items-center justify-center rounded-sm bg-success font-mono text-xs font-bold text-bg"
      >
        ✓
      </button>
    ) : t.state === "cancelled" ? (
      <button
        onClick={p.onToggle}
        title="Restore to pending"
        className="flex h-5 w-5 items-center justify-center rounded-sm bg-heat-grey font-mono text-xs text-secondary"
      >
        ✕
      </button>
    ) : (
      <button
        onClick={p.onToggle}
        title="Mark done"
        className="h-5 w-5 rounded-sm border-2 border-secondary hover:border-primary"
      />
    );

  return (
    <li
      draggable={p.draggable}
      onDragStart={p.onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={p.onDropOn}
      onContextMenu={(e) => {
        e.preventDefault();
        if (t.state !== "cancelled") p.onCancel();
      }}
      className="group rounded-md border border-transparent hover:border-hairline hover:bg-raised"
    >
      <div className="flex items-center gap-3 px-2 py-2">
        {/* timed tasks are clock-ordered; only untimed ones reorder by hand */}
        <span
          className={
            p.draggable
              ? "cursor-grab font-mono text-xs text-disabled opacity-0 group-hover:opacity-100"
              : "select-none font-mono text-xs opacity-0"
          }
          title={p.draggable ? "Drag to reorder" : undefined}
        >
          ⠿
        </span>
        {stateControl}
        {(t.start_time || t.end_time) && (
          <button
            onClick={() => setOpen(!open)}
            className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-secondary"
          >
            {t.start_time ?? "—"}–{t.end_time ?? "—"}
          </button>
        )}
        <button
          onClick={() => setOpen(!open)}
          className={`min-w-0 flex-1 truncate text-left text-sm ${
            t.state === "cancelled" ? "text-disabled line-through" : ""
          }`}
        >
          {t.title}
        </button>
        {t.state !== "cancelled" && (
          <button
            onClick={p.onCancel}
            title="Cancel task"
            className="px-1 font-mono text-xs text-disabled opacity-0 hover:text-failure group-hover:opacity-100"
          >
            ✕
          </button>
        )}
        <button
          onClick={() => setOpen(!open)}
          className={`px-1 font-mono text-xs text-secondary transition-transform ${open ? "rotate-180" : ""}`}
        >
          ⌄
        </button>
      </div>
      {open && (
        <div className="flex flex-col gap-2 px-10 pb-3">
          <input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => e.key === "Enter" && commitTitle()}
            placeholder="Task title"
            className="w-full rounded-md border border-hairline bg-bg px-2 py-1 text-sm focus:outline-none"
          />
          <textarea
            value={desc.value}
            onChange={(e) => desc.onChange(e.target.value)}
            onBlur={desc.flush}
            rows={2}
            placeholder="Description…"
            className="w-full resize-y rounded-md border border-hairline bg-bg p-2 text-sm placeholder:text-disabled focus:outline-none"
          />
          <div className="flex items-center gap-2 text-xs text-secondary">
            <TimeField
              value={t.start_time}
              onCommit={(v) => p.onSave(t.title, t.description, v, t.end_time)}
            />
            –
            <TimeField
              value={t.end_time}
              onCommit={(v) => p.onSave(t.title, t.description, t.start_time, v)}
            />
            <button onClick={p.onDelete} className="ml-auto text-disabled hover:text-failure">
              Delete
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
