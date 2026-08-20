import type { JournalField } from "../lib/types";
import { useAutosave } from "./useAutosave";

const META: Record<JournalField, { icon: string; label: string; placeholder: string; color: string }> = {
  success: { icon: "✓", label: "Success", placeholder: "What worked today", color: "var(--color-success)" },
  failure: { icon: "✕", label: "Failure", placeholder: "What went wrong", color: "var(--color-failure)" },
  warning: {
    icon: "⚠",
    label: "Warning",
    placeholder: "Thoughts and signals about the day",
    color: "var(--color-warning)",
  },
  todo: { icon: "▶", label: "Todo", placeholder: "What must happen tomorrow", color: "var(--color-todo)" },
};

interface Props {
  field: JournalField;
  value: string;
  disabled: boolean;
  onSave: (text: string) => void;
}

export default function JournalCard({ field, value, disabled, onSave }: Props) {
  const meta = META[field];
  const text = useAutosave(value, onSave);

  return (
    <div
      className={`rounded-card border border-hairline bg-surface ${disabled ? "opacity-50" : ""}`}
      style={{ borderLeft: `3px solid ${meta.color}` }}
    >
      <div className="flex items-center gap-2 px-3 pt-2.5">
        <span className="font-mono text-sm" style={{ color: meta.color }}>
          {meta.icon}
        </span>
        <span className="text-sm font-medium">{meta.label}</span>
        {field === "todo" && (
          <span className="ml-auto text-[11px] italic text-disabled">carries over to tomorrow</span>
        )}
      </div>
      <textarea
        value={text.value}
        onChange={(e) => text.onChange(e.target.value)}
        onBlur={text.flush}
        disabled={disabled}
        rows={4}
        placeholder={disabled ? "Unlocks when the day arrives" : meta.placeholder}
        className="journal-text w-full resize-y bg-transparent px-3 pb-3 pt-1.5 placeholder:text-disabled focus:outline-none"
      />
    </div>
  );
}
