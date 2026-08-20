import { useState } from "react";
import { format } from "date-fns";
import type { Goal, GoalStatus } from "../lib/types";
import { fromIso } from "../lib/dates";
import { api } from "../lib/api";
import { useGoals, useGoalsMutation } from "../lib/hooks";
import DateField from "../components/DateField";

/** Full-screen goals overlay (design spec §4.4): one-level tree of goal cards,
 *  progress from sub-goal completion, inline add/edit. */
export default function GoalsView({ onClose }: { onClose: () => void }) {
  const goals = useGoals();
  const createGoal = useGoalsMutation(api.createGoal);
  const [newTitle, setNewTitle] = useState("");

  const addRoot = () => {
    if (!newTitle.trim()) return;
    createGoal.mutate([null, newTitle.trim(), "", null]);
    setNewTitle("");
  };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg/95 backdrop-blur-sm">
      <div className="mx-auto max-w-5xl p-6">
        <header className="mb-6 flex items-center">
          <h2 className="font-mono text-xl font-bold tracking-widest">GOALS</h2>
          <button
            onClick={onClose}
            title="Close (Esc)"
            className="ml-auto rounded px-3 py-1 font-mono text-secondary hover:bg-raised hover:text-primary"
          >
            ✕
          </button>
        </header>

        <div className="mb-6 flex items-center gap-2 rounded-md border border-hairline bg-surface px-3 py-2">
          <span className="font-mono text-secondary">+</span>
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addRoot()}
            placeholder={goals.data?.length ? "Add a goal…" : "Add your first goal"}
            className="flex-1 bg-transparent text-sm placeholder:text-disabled focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(goals.data ?? []).map((g) => (
            <GoalCard key={g.id} goal={g} />
          ))}
        </div>
      </div>
    </div>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
  const updateGoal = useGoalsMutation(api.updateGoal);
  const setStatus = useGoalsMutation(api.setGoalStatus);
  const deleteGoal = useGoalsMutation(api.deleteGoal);
  const createGoal = useGoalsMutation(api.createGoal);
  const [subTitle, setSubTitle] = useState("");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(goal.title);

  const total = goal.children.length;
  const done = goal.children.filter((c) => c.status === "done").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : goal.status === "done" ? 100 : 0;

  const saveTitle = () => {
    setEditing(false);
    if (title.trim() && title !== goal.title) {
      updateGoal.mutate([goal.id, title.trim(), goal.description, goal.target_date]);
    } else {
      setTitle(goal.title);
    }
  };

  const dropped = goal.status === "dropped";

  return (
    <section
      className={`rounded-card border border-hairline bg-surface p-4 ${dropped ? "opacity-50" : ""}`}
    >
      <header className="flex items-center gap-2">
        {editing ? (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => e.key === "Enter" && saveTitle()}
            autoFocus
            className="flex-1 rounded border border-hairline bg-bg px-1.5 py-0.5 font-medium focus:outline-none"
          />
        ) : (
          <button
            onClick={() => setEditing(true)}
            className={`flex-1 text-left font-medium ${goal.status === "done" ? "text-success" : ""}`}
            title="Click to rename"
          >
            {goal.title}
          </button>
        )}
        <TargetDateInput goal={goal} />
        {total === 0 && (
          <button
            onClick={() => setStatus.mutate([goal.id, goal.status === "done" ? "active" : "done"])}
            title="Toggle done"
            className={`h-5 w-5 rounded-sm font-mono text-xs font-bold ${
              goal.status === "done"
                ? "bg-success text-bg"
                : "border-2 border-secondary hover:border-primary"
            }`}
          >
            {goal.status === "done" ? "✓" : ""}
          </button>
        )}
        <StatusMenu status={goal.status} onSelect={(s) => setStatus.mutate([goal.id, s])} />
        <button
          onClick={() => deleteGoal.mutate([goal.id])}
          title="Delete goal (and sub-goals)"
          className="font-mono text-xs text-disabled hover:text-failure"
        >
          ✕
        </button>
      </header>

      {total > 0 && (
        <div className="mt-2.5 h-1 overflow-hidden rounded bg-hairline">
          <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}

      <ul className="mt-2.5 flex flex-col gap-1">
        {goal.children.map((c) => (
          <SubGoal key={c.id} sub={c} />
        ))}
        <li className="mt-1 flex items-center gap-2">
          <span className="font-mono text-xs text-disabled">+</span>
          <input
            value={subTitle}
            onChange={(e) => setSubTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && subTitle.trim()) {
                createGoal.mutate([goal.id, subTitle.trim(), "", null]);
                setSubTitle("");
              }
            }}
            placeholder="Add sub-goal…"
            className="flex-1 bg-transparent text-sm placeholder:text-disabled focus:outline-none"
          />
        </li>
      </ul>
    </section>
  );
}

function SubGoal({ sub }: { sub: Goal }) {
  const setStatus = useGoalsMutation(api.setGoalStatus);
  const deleteGoal = useGoalsMutation(api.deleteGoal);
  return (
    <li className="group flex items-center gap-2">
      <button
        onClick={() => setStatus.mutate([sub.id, sub.status === "done" ? "active" : "done"])}
        className={`h-4 w-4 shrink-0 rounded-sm font-mono text-[10px] font-bold ${
          sub.status === "done" ? "bg-success text-bg" : "border-2 border-secondary hover:border-primary"
        }`}
      >
        {sub.status === "done" ? "✓" : ""}
      </button>
      <span className={`text-sm ${sub.status === "done" ? "text-secondary" : ""}`}>{sub.title}</span>
      {sub.target_date && (
        <span className="font-mono text-[11px] text-disabled">
          by {format(fromIso(sub.target_date), "MMM")}
        </span>
      )}
      <button
        onClick={() => deleteGoal.mutate([sub.id])}
        className="ml-auto font-mono text-xs text-disabled opacity-0 hover:text-failure group-hover:opacity-100"
      >
        ✕
      </button>
    </li>
  );
}

function TargetDateInput({ goal }: { goal: Goal }) {
  const updateGoal = useGoalsMutation(api.updateGoal);
  return (
    <span title="Target date — 'YYYY-MM' means end of that month">
      <DateField
        value={goal.target_date}
        month="end"
        placeholder="no deadline"
        onCommit={(d) => updateGoal.mutate([goal.id, goal.title, goal.description, d])}
      />
    </span>
  );
}

function StatusMenu({ status, onSelect }: { status: GoalStatus; onSelect: (s: GoalStatus) => void }) {
  return (
    <select
      value={status}
      onChange={(e) => onSelect(e.target.value as GoalStatus)}
      className="rounded border border-hairline bg-bg px-1 py-0.5 text-[11px] text-secondary focus:outline-none"
      title="Status"
    >
      <option value="active">active</option>
      <option value="done">done</option>
      <option value="dropped">dropped</option>
    </select>
  );
}
