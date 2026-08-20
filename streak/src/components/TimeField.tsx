import { useEffect, useState } from "react";

// Engine-independent time entry (defects.md DEF-7): WebKitGTK — the webview the
// packaged app runs in — has no picker UI for <input type="time">, so time
// fields must be plain text. Accepts "9", "09", "930", "9:30", "17:30";
// normalizes to 'HH:MM' on blur/Enter, reverts on invalid input. "24:00" is
// the end-of-day marker, matching backend validation.

function normalize(raw: string): string | null | "invalid" {
  const s = raw.trim();
  if (s === "") return null;
  const m = /^(\d{1,2}):?(\d{2})?$/.exec(s);
  if (!m) return "invalid";
  const h = Number(m[1]);
  const min = m[2] !== undefined ? Number(m[2]) : 0;
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return "invalid";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

interface Props {
  value: string | null;
  onCommit: (v: string | null) => void;
  /** Called after a successful commit via Enter (quick-add submits on it). */
  onEnter?: () => void;
  placeholder?: string;
}

export default function TimeField({ value, onCommit, onEnter, placeholder = "HH:MM" }: Props) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);

  const commit = (): boolean => {
    const n = normalize(text);
    if (n === "invalid") {
      setText(value ?? ""); // revert, same as native pickers do
      return false;
    }
    setText(n ?? "");
    if (n !== value) onCommit(n);
    return true;
  };

  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && commit()) onEnter?.();
      }}
      placeholder={placeholder}
      inputMode="numeric"
      size={5}
      className="w-14 rounded border border-hairline bg-bg px-1 py-0.5 text-center font-mono text-xs
        text-secondary placeholder:text-disabled focus:text-primary focus:outline-none"
    />
  );
}
