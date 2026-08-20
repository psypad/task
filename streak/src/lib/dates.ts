import { addDays, addMonths, format, parse } from "date-fns";
import type { IsoDate } from "./types";

export const ISO = "yyyy-MM-dd";

export function toIso(d: Date): IsoDate {
  return format(d, ISO);
}

export function fromIso(s: IsoDate): Date {
  return parse(s, ISO, new Date());
}

export function todayIso(): IsoDate {
  return toIso(new Date());
}

export function shiftDays(s: IsoDate, n: number): IsoDate {
  return toIso(addDays(fromIso(s), n));
}

export function shiftMonths(s: IsoDate, n: number): IsoDate {
  return toIso(addMonths(fromIso(s), n));
}

/** 'HH:MM' → minutes since midnight; null/invalid → null. */
export function timeToMinutes(t: string | null): number | null {
  if (!t) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
