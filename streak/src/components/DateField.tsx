import { useEffect, useState } from "react";
import type { IsoDate } from "../lib/types";

// Engine-independent date entry (defects.md DEF-7, DEF-9): WebKitGTK — the
// webview the packaged app runs in — ships no calendar picker for
// <input type="date">, so date fields must be plain text. Accepts
// "2026-10-15", "2026/10/15", "2026-10" (whole month) and "20261015";
// normalizes to 'YYYY-MM-DD' on blur/Enter, reverts on invalid input.

/** A month with no day resolves to the 1st ("start") or the last day ("end").
 *  Deadlines want "end" — "by Oct 2026" means the month is still on time. */
export type MonthResolution = "start" | "end";

function lastDayOfMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate(); // day 0 of next month = last of this one
}

function normalize(raw: string, month: MonthResolution): IsoDate | null | "invalid" {
  const s = raw.trim();
  if (s === "") return null;
  const m = /^(\d{4})[-/]?(\d{1,2})(?:[-/]?(\d{1,2}))?$/.exec(s);
  if (!m) return "invalid";
  const year = Number(m[1]);
  const mon = Number(m[2]);
  if (mon < 1 || mon > 12) return "invalid";
  const last = lastDayOfMonth(year, mon);
  const day = m[3] !== undefined ? Number(m[3]) : month === "end" ? last : 1;
  if (day < 1 || day > last) return "invalid";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${year}-${p(mon)}-${p(day)}`;
}

interface Props {
  value: IsoDate | null;
  onCommit: (v: IsoDate | null) => void;
  /** How a bare "YYYY-MM" is expanded. */
  month?: MonthResolution;
  /** Reject (and revert) dates after this one — e.g. a start date can't be future. */
  max?: IsoDate;
  /** When false, clearing the field reverts instead of committing null. */
  allowEmpty?: boolean;
  placeholder?: string;
  className?: string;
}

export default function DateField({
  value,
  onCommit,
  month = "start",
  max,
  allowEmpty = true,
  placeholder = "YYYY-MM-DD",
  className = "",
}: Props) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);

  const commit = () => {
    const n = normalize(text, month);
    // ISO dates compare correctly as strings, so `max` needs no parsing.
    if (n === "invalid" || (n === null && !allowEmpty) || (n !== null && max !== undefined && n > max)) {
      setText(value ?? ""); // revert, same as native pickers do
      return;
    }
    setText(n ?? "");
    if (n !== value) onCommit(n);
  };

  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setText(value ?? "");
      }}
      placeholder={placeholder}
      inputMode="numeric"
      size={10}
      className={`w-[6.5rem] rounded border border-hairline bg-bg px-1 py-0.5 text-center font-mono
        text-xs text-secondary placeholder:text-disabled focus:text-primary focus:outline-none ${className}`}
    />
  );
}
